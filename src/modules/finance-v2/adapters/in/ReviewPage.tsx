import { hasOnlyQrBaseLines } from "../../domain/services/review.ts";
import { useEffect, useState, type ReactNode } from "react";
import logo from "./assets/mezza-logo.png";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertBanner, Button, IconChevronLeft, IconTrash, Skeleton } from "../../../../components/ui/index.ts";
import { READ_SOURCE_LABEL } from "./format.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { DocumentViewer } from "./DocumentViewer.tsx";
import { DetailSection, DuplicateWarning, EssentialFields, IssuesSummary, Section, StockToggle } from "./review-parts.tsx";
import { useReviewDraft } from "./use-review-draft.ts";
import { useLineCheck } from "./use-line-check.ts";
import { LineCheckBar } from "./LineCheckBar.tsx";
import { SplitPane } from "./SplitPane.tsx";
import { DeleteDraftDialog } from "./DeleteDraftDialog.tsx";
import { GLASS_BACKDROP, GLASS_BAR, GLASS_PANEL } from "./glass.ts";


/**
 * Opção A — revisão em ecrã inteiro (Q20): o documento original à esquerda, o formulário à direita
 * e «Confirmar e seguinte» em baixo. Só o essencial à vista; o «Detalhe» abre sozinho se houver
 * problema lá dentro (Q21).
 */
export function ReviewPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const r = useReviewDraft(id);
  const mod = useFinanceV2Module();
  const PATHS = mod.paths;
  const check = useLineCheck(r.draft?.lines ?? []);
  const [doc, setDoc] = useState<{ id: string; value: InvoiceDocument | null } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void mod.openDocument.execute(id).then((d) => alive && setDoc({ id, value: d }));
    return () => {
      alive = false;
    };
  }, [id, mod]);

  if (r.loading || (r.stored && !r.draft)) {
    return <FullScreen><div className="m-auto w-full max-w-xl space-y-3 p-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div></FullScreen>;
  }
  if (!r.stored || !r.draft) {
    return (
      <FullScreen>
        <div className="m-auto max-w-sm p-6 text-center">
          <p className="text-sm font-medium text-navy-900">Esta fatura já não existe.</p>
          <Link to={PATHS.invoices} className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">Voltar às faturas</Link>
        </div>
      </FullScreen>
    );
  }
  const draft = r.draft;

  const confirm = async () => {
    const next = await r.confirm();
    if (next === false) return;
    navigate(next ? PATHS.review(next) : PATHS.invoices);
  };
  // Apagada: segue para a seguinte da fila (como «Confirmar e seguinte») ou volta à lista.
  const remove = async (reason: string | null, confirmStock: boolean): Promise<"stock" | "done"> => {
    const next = await r.remove(reason, confirmStock);
    if (next === "stock") return "stock";
    if (next === false) return "done";
    setDeleting(null);
    navigate(next ? PATHS.review(next) : PATHS.invoices, { replace: true });
    return "done";
  };
  const canDelete = !r.isConfirmed;
  const saveAndExit = async () => {
    await r.save();
    navigate(PATHS.invoices);
  };

  return (
    <FullScreen>
      <header className={`flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6 ${GLASS_BAR}`}>
        <img src={logo} alt="Mezza" className="fv2-logo h-7 w-auto" />
        <span className="h-5 w-px bg-line" aria-hidden />
        <Link to={PATHS.invoices} className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary hover:text-navy-900">
          <IconChevronLeft size={16} /> Faturas
        </Link>
        <span className="h-5 w-px bg-line" aria-hidden />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-navy-900">
          {r.isConfirmed ? "Fatura confirmada" : "Rever fatura"}
          {draft.entryNumber != null && <span className="font-normal text-ink-muted"> · Nº {draft.entryNumber}</span>}
          {draft.supplier.name && <span className="font-normal text-ink-secondary"> · {draft.supplier.name}</span>}
        </h1>
        <span className="rounded-md bg-surface-soft px-2 py-0.5 text-xs text-ink-secondary">{READ_SOURCE_LABEL[draft.readSource]}</span>
        {!r.isConfirmed && r.position.total > 0 && <span className="text-sm tabular-nums text-ink-secondary">{r.position.index} de {r.position.total}</span>}
      </header>

      <SplitPane
        initialRight={660}
        left={
        <DocumentViewer
          key={`doc-${id}`}
          document={doc?.id === id ? doc.value : null}
          className="flex-1"
          focusLine={check.focused ? { key: check.requestKey, line: { description: check.focused.description, totalCents: check.focused.totalCents, unitCents: check.focused.unitCents } } : null}
          hoverLine={check.hovered ? { id: check.hovered.id, line: { description: check.hovered.description, totalCents: check.hovered.totalCents, unitCents: check.hovered.unitCents } } : null}
          overlay={<LineCheckBar check={check} />}
        />
        }
        right={
        // key: os campos com texto local (valores) recomeçam ao passar à fatura seguinte.
        <div key={draft.id} className={`h-full min-h-0 overflow-y-auto border-l border-white/60 ${GLASS_PANEL}`}>
          <div className="mx-auto max-w-xl space-y-5 p-4 sm:p-6">
            <DuplicateWarning
              draft={draft}
              partner={r.duplicatePartner}
              partnerHref={r.duplicatePartner ? (r.duplicatePartner.reviewStatus === "confirmed" ? PATHS.sheet(r.duplicatePartner.id) : PATHS.review(r.duplicatePartner.id)) : null}
              onDelete={canDelete ? () => setDeleting(draft.id) : undefined}
            />
            {r.error && <AlertBanner tone="danger" title="Ainda não dá para confirmar">{r.error}</AlertBanner>}
            <Section title="Essencial">
              <EssentialFields draft={draft} issues={r.issues} categories={r.categories} suppliers={r.suppliers} update={r.update} />
            </Section>
            {r.showStock && (
              <Section title="Stock">
                <StockToggle draft={draft} update={r.update} />
              </Section>
            )}
            {!r.isConfirmed && hasOnlyQrBaseLines(draft) && (
              <ReadLinesBar
                onRead={async () => {
                  const fresh = await mod.readInvoiceLines.execute(draft.id);
                  r.update({ lines: fresh.lines });
                }}
              />
            )}
            <DetailSection
              invoice={draft}
              categories={r.categories}
              onLines={(lines) => r.update({ lines })}
              onFix={(fixed) => r.update({ lines: fixed.lines, totalCents: fixed.totalCents })}
              onLocate={check.focus}
              onHover={check.hover}
              activeLineId={check.focused?.id ?? null}
              checkedIds={check.checked}
            />
            {r.isConfirmed && <p className="text-xs text-ink-muted">Confirmada. As alterações ficam registadas no histórico da fatura.</p>}
          </div>
        </div>
        }
      />

      <footer className={`flex flex-wrap items-center gap-3 border-t px-4 py-3 sm:px-6 ${GLASS_BAR}`}>
        {canDelete && (
          <Button variant="danger" icon={<IconTrash size={16} />} onClick={() => setDeleting(draft.id)} disabled={r.busy}>
            Apagar
          </Button>
        )}
        <IssuesSummary issues={r.issues} />
        {!r.isConfirmed && <Button variant="secondary" onClick={() => void saveAndExit()} disabled={r.busy}>Guardar e sair</Button>}
        <Button variant="primary" onClick={() => void confirm()} disabled={r.blocking.length > 0} loading={r.busy}>
          {r.isConfirmed ? "Guardar alterações" : r.position.nextId ? "Confirmar e seguinte" : "Confirmar"}
        </Button>
      </footer>
      {deleting === draft.id && <DeleteDraftDialog draft={draft} onClose={() => setDeleting(null)} onDelete={remove} />}
    </FullScreen>
  );
}

function FullScreen({ children }: { children: ReactNode }) {
  // Ecrã inteiro à direita da barra lateral (que recolhe sozinha aqui): nunca por baixo dela.
  return <div className={`fixed inset-y-0 left-0 right-0 z-30 flex flex-col md:left-[var(--app-sidebar-w,0px)] ${GLASS_BACKDROP}`}>{children}</div>;
}

/** Fatura lida só pelo QR da AT (decisão A, 2026-12-05): as linhas são as bases por taxa; «Ler linhas» pede o detalhe à IA. */
function ReadLinesBar({ onRead }: { onRead: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="fv2-hint flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 text-sm">
      <span className="min-w-0 flex-1">As linhas são só as bases do QR da AT por taxa de IVA (valores certificados). «Ler linhas» lê os artigos pelo modelo do fornecedor e, se não houver modelo, pela IA.</span>
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await onRead();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Não foi possível ler as linhas.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Ler linhas
      </Button>
      {error && <p className="w-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
