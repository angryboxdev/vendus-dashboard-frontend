import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertBanner, Button, IconCheck, IconClose, Skeleton } from "../../../../components/ui/index.ts";
import { READ_SOURCE_LABEL } from "./format.ts";
import { DetailSection, DocumentPreview, DuplicateWarning, EssentialFields, IssuesSummary, StockToggle } from "./review-parts.tsx";
import { variantPaths } from "./routes.ts";
import { useReviewDraft } from "./use-review-draft.ts";

const PATHS = variantPaths("c");

/**
 * Opção C — revisão guiada, cartão a cartão: um documento de cada vez, centrado, com a fila em
 * pontos no topo. «Saltar» deixa a fatura para depois; no fim, um ecrã de «tudo revisto».
 */
export function GuidedReviewPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const r = useReviewDraft(id === "fim" ? null : id);
  const [zoom, setZoom] = useState(false);
  const [confirmedCount, setConfirmedCount] = useState(0);

  const shell = (content: ReactNode) => (
    <div className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-surface-app">
      <div className="flex items-center justify-between px-4 py-3 sm:px-6">
        <p className="text-sm font-medium text-ink-secondary">Revisão de faturas</p>
        <Link to={PATHS.invoices} aria-label="Sair da revisão" className="rounded-lg p-2 text-ink-muted hover:bg-white hover:text-navy-900"><IconClose size={18} /></Link>
      </div>
      {content}
    </div>
  );

  if (id === "fim") {
    return shell(
      <div className="m-auto max-w-md p-6 text-center motion-safe:animate-motion-fade">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><IconCheck size={26} /></span>
        <h1 className="mt-4 text-xl font-semibold text-navy-900">Tudo revisto</h1>
        <p className="mt-1 text-sm text-ink-secondary">Não há mais faturas à espera de confirmação.</p>
        <Button className="mt-5" variant="primary" onClick={() => navigate(PATHS.invoices)}>Voltar às faturas</Button>
      </div>,
    );
  }
  if (r.loading || (r.stored && !r.draft)) return shell(<div className="mx-auto w-full max-w-3xl space-y-3 p-6"><Skeleton className="h-64 w-full" /></div>);
  if (!r.stored || !r.draft) return shell(<p className="m-auto text-sm text-ink-secondary">Esta fatura já não existe.</p>);
  const draft = r.draft;

  const goNext = (next: string | null) => navigate(next ? PATHS.review(next) : r.isConfirmed ? PATHS.invoices : PATHS.review("fim"));
  const confirm = async () => {
    const next = await r.confirm();
    if (next === false) return;
    setConfirmedCount((c) => c + 1);
    goNext(next);
  };
  const skip = () => goNext(r.position.nextId);

  return shell(
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 pb-10 sm:px-6">
      {!r.isConfirmed && r.position.total > 0 && (
        <div className="mb-4 flex flex-col items-center gap-2">
          <div className="flex gap-1.5" aria-hidden>
            {r.queueIds.map((q) => <span key={q} className={`h-1.5 rounded-full transition-all ${q === id ? "w-6 bg-brand-500" : "w-1.5 bg-line"}`} />)}
          </div>
          <p className="text-xs text-ink-secondary">Fatura {r.position.index} de {r.position.total}{confirmedCount > 0 ? ` · ${confirmedCount} confirmadas agora` : ""}</p>
        </div>
      )}

      <article key={draft.id} className="overflow-hidden rounded-3xl border border-line bg-surface-card shadow-pop motion-safe:animate-motion-fade">
        <div className="grid md:grid-cols-[260px_1fr]">
          <div className="border-b border-line bg-navy-900/[0.03] p-4 md:border-b-0 md:border-r">
            <div className="max-h-[340px] overflow-hidden rounded-xl">
              <DocumentPreview invoice={draft} categories={r.categories} className="flex flex-col [&>p]:hidden [&>div]:overflow-hidden [&>div]:p-0 [&_article]:w-[560px] [&_article]:max-w-none [&_article]:origin-top-left [&_article]:scale-[0.4] [&_article]:mb-[-60%] [&_img]:w-full [&_iframe]:min-h-[320px]" />
            </div>
            <Button className="mt-3 w-full" size="sm" variant="secondary" onClick={() => setZoom(true)}>Ampliar documento</Button>
            <p className="mt-2 text-center text-xs text-ink-muted">{READ_SOURCE_LABEL[draft.readSource]}</p>
          </div>
          <div className="space-y-5 p-5 sm:p-6">
            <div>
              <h1 className="text-lg font-semibold text-navy-900">{r.isConfirmed ? "Fatura confirmada" : "Está tudo certo nesta fatura?"}</h1>
              <p className="text-sm text-ink-secondary">Os campos com aviso são os que a leitura não teve a certeza.</p>
            </div>
            <DuplicateWarning draft={draft} />
            {r.error && <AlertBanner tone="danger" title="Ainda não dá para confirmar">{r.error}</AlertBanner>}
            <EssentialFields draft={draft} issues={r.issues} categories={r.categories} suppliers={r.suppliers} update={r.update} />
            {r.showStock && <div className="rounded-2xl bg-surface-soft/60 p-4"><StockToggle draft={draft} update={r.update} /></div>}
            <DetailSection invoice={draft} categories={r.categories} onLines={(lines) => r.update({ lines })} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-white px-5 py-4 sm:px-6">
          <IssuesSummary issues={r.issues} />
          {!r.isConfirmed && <Button variant="tertiary" onClick={skip}>Saltar</Button>}
          {!r.isConfirmed && <Button variant="secondary" onClick={async () => { await r.save(); navigate(PATHS.invoices); }}>Guardar e sair</Button>}
          <Button variant="primary" icon={<IconCheck size={16} />} onClick={() => void confirm()} disabled={r.blocking.length > 0} loading={r.busy}>
            {r.isConfirmed ? "Guardar alterações" : "Confirmar"}
          </Button>
        </div>
      </article>

      {zoom && (
        <div className="fixed inset-0 z-40 flex flex-col bg-navy-950/60 p-4 sm:p-8" role="dialog" aria-label="Documento ampliado" onClick={() => setZoom(false)}>
          <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-hidden rounded-2xl bg-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end p-2"><button type="button" aria-label="Fechar" className="rounded-lg p-2 text-ink-muted hover:bg-surface-soft" onClick={() => setZoom(false)}><IconClose size={18} /></button></div>
            <DocumentPreview invoice={draft} categories={r.categories} className="flex min-h-0 flex-1 flex-col" />
          </div>
        </div>
      )}
    </div>,
  );
}
