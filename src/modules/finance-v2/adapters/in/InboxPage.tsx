import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertBanner, AppIcon, Button, EmptyState, SearchInput, SegmentedControl, StatusBadge } from "../../../../components/ui/index.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { inPeriod } from "../../domain/entities/period.ts";
import { derivePaymentState, outstandingCents } from "../../domain/entities/payment-state.ts";
import { sortByUrgency } from "../../domain/entities/due-date.ts";
import { DueLabel } from "./DueLabel.tsx";
import { ACCEPTED_TYPES, RECEIVED_STATUS_LABEL, needsAttention } from "../../domain/entities/received-document.ts";
import { reviewIssues } from "../../domain/services/review.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { READ_SOURCE_LABEL, dmy, eur, todayYmd } from "./format.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";
import { PeriodSelector } from "./PeriodSelector.tsx";
import { usePeriod } from "./period-context.tsx";
import { DetailSection, DocumentPreview, DuplicateWarning, EssentialFields, IssuesSummary, Section, StockToggle } from "./review-parts.tsx";
import { useReviewDraft } from "./use-review-draft.ts";
import { useSubmitFiles } from "./use-submit-files.ts";

type Box = "review" | "all";

/**
 * Opção B — caixa de entrada (estilo email): lista à esquerda, a fatura aberta à direita, na mesma
 * página. Confirmar passa logo à seguinte sem sair da lista; ↑/↓ mudam de fatura.
 */
export function InboxPage() {
  const mod = useFinanceV2Module();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("sel");
  const r = useReviewDraft(selectedId);
  const { period } = usePeriod();
  const { submit, feedback, clearFeedback } = useSubmitFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [box, setBox] = useState<Box>("review");
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pane, setPane] = useState<"data" | "document">("data");
  const today = todayYmd();

  const attention = r.documents.filter(needsAttention);
  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = r.invoices
      .filter((i) => (box === "review" ? i.reviewStatus === "to_review" : i.reviewStatus === "confirmed" && inPeriod(period, i.issueDate)))
      .filter((i) => !q || i.supplier.name.toLowerCase().includes(q) || i.number.toLowerCase().includes(q))
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    return box === "review" ? sortByUrgency(list, todayYmd()) : list;
  }, [r.invoices, box, period, search]);

  const select = (id: string | null) =>
    setParams((p) => {
      if (id) p.set("sel", id);
      else p.delete("sel");
      return p;
    }, { replace: true });

  // Sem seleção, abre a primeira da lista (quando há).
  useEffect(() => {
    if (!selectedId && items.length > 0 && !r.loading) select(items[0]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, items.length, r.loading]);

  const move = (delta: number) => {
    const idx = items.findIndex((i) => i.id === selectedId);
    const next = items[Math.min(items.length - 1, Math.max(0, idx + delta))];
    if (next) select(next.id);
  };
  const onListKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); move(1); }
    if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); move(-1); }
  };

  const confirm = async () => {
    const next = await r.confirm();
    if (next === false) return;
    select(box === "review" ? next : selectedId);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void submit(e.dataTransfer.files);
  };

  return (
    <div
      className="relative flex h-[calc(100vh-3rem)] min-h-[560px] flex-col bg-surface-app"
      onDragEnter={(e) => { if (e.dataTransfer.types.includes("Files")) setDragging(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      <input ref={fileInput} type="file" multiple accept={ACCEPTED_TYPES.join(",")} className="hidden" onChange={(e) => { void submit(e.target.files); e.target.value = ""; }} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void submit(e.target.files); e.target.value = ""; }} />

      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <h1 className="text-xl font-semibold tracking-tight text-navy-900">Faturas</h1>
        <SegmentedControl<Box>
          label="Caixa"
          value={box}
          onChange={(b) => { setBox(b); select(null); }}
          items={[
            { key: "review", label: <span>Por rever <span className="ml-1 rounded-full bg-brand-50 px-1.5 text-xs text-brand-600">{r.queueIds.length}</span></span> },
            { key: "all", label: "Todas" },
          ]}
        />
        {box === "all" && <PeriodSelector />}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<AppIcon name="camera" size={15} />} onClick={() => cameraInput.current?.click()}>Fotografia</Button>
          <Button variant="primary" size="sm" icon={<AppIcon name="upload" size={15} />} onClick={() => fileInput.current?.click()}>Adicionar faturas</Button>
        </div>
      </header>

      {feedback && feedback.rejected.length > 0 && (
        <div className="px-4 pt-3 sm:px-6">
          <AlertBanner tone="warning" title={`${feedback.rejected.length} ${feedback.rejected.length === 1 ? "ficheiro recusado" : "ficheiros recusados"}`} action={<Button size="sm" variant="tertiary" onClick={clearFeedback}>Fechar</Button>}>
            Só PDF, JPG ou PNG até 20 MB.
          </AlertBanner>
        </div>
      )}

      <div className="grid min-h-0 flex-1 md:grid-cols-[360px_1fr]">
        {/* Lista */}
        <aside className="flex min-h-0 flex-col border-r border-line bg-white">
          <div className="border-b border-line-subtle p-3">
            <SearchInput label="Pesquisar" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" role="listbox" aria-label="Faturas" tabIndex={0} onKeyDown={onListKey}>
            {box === "review" && attention.map((d) => (
              <div key={d.id} className="border-b border-line-subtle bg-amber-50/50 px-4 py-3">
                <p className="truncate text-sm font-medium text-ink">{d.fileName}</p>
                <p className="text-xs text-amber-700">{RECEIVED_STATUS_LABEL[d.status]}</p>
                <div className="mt-1.5 flex gap-3">
                  {d.status === "read_error" && <button type="button" className="text-xs font-semibold text-brand-600 hover:underline" onClick={() => void mod.retryReading.execute(d.id)}>Tentar de novo</button>}
                  <button type="button" className="text-xs font-medium text-ink-secondary hover:underline" onClick={async () => select(await mod.startManualEntry.execute(d.id))}>Lançar à mão</button>
                </div>
              </div>
            ))}
            {items.length === 0 && attention.length === 0 && (
              <EmptyState title={box === "review" ? "Nada por rever" : "Sem faturas neste período"} description={box === "review" ? "Arraste faturas para esta página." : undefined} />
            )}
            {items.map((i) => (
              <InboxRow key={i.id} invoice={i} selected={i.id === selectedId} today={today} onSelect={() => select(i.id)} />
            ))}
          </div>
          {items.length > 0 && <p className="border-t border-line-subtle px-4 py-2 text-xs text-ink-muted">↑ ↓ para mudar de fatura</p>}
        </aside>

        {/* Fatura aberta */}
        <section className="flex min-h-0 flex-col">
          {!r.draft ? (
            <div className="m-auto"><EmptyState title="Escolha uma fatura" description="Abre aqui, ao lado da lista." /></div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-navy-900">{r.draft.supplier.name || "Fornecedor por identificar"}</p>
                  <p className="text-xs text-ink-secondary">{r.draft.number || "sem número"} · {READ_SOURCE_LABEL[r.draft.readSource]}{!r.isConfirmed && r.position.total > 0 ? ` · ${r.position.index} de ${r.position.total}` : ""}</p>
                </div>
                <SegmentedControl<"data" | "document">
                  label="Vista"
                  size="sm"
                  value={pane}
                  onChange={setPane}
                  items={[{ key: "data", label: "Dados" }, { key: "document", label: "Documento" }]}
                />
              </div>
              {pane === "document" ? (
                <DocumentPreview invoice={r.draft} categories={r.categories} className="flex min-h-0 flex-1 flex-col bg-navy-900/[0.04]" />
              ) : (
                <div key={r.draft.id} className="min-h-0 flex-1 overflow-y-auto">
                  <div className="mx-auto max-w-2xl space-y-4 p-5">
                    <DuplicateWarning draft={r.draft} />
                    {r.error && <AlertBanner tone="danger" title="Ainda não dá para confirmar">{r.error}</AlertBanner>}
                    <Section title="Essencial">
                      <EssentialFields draft={r.draft} issues={r.issues} categories={r.categories} suppliers={r.suppliers} update={r.update} />
                    </Section>
                    {r.showStock && <Section title="Stock"><StockToggle draft={r.draft} update={r.update} /></Section>}
                    <DetailSection invoice={r.draft} categories={r.categories} onLines={(lines) => r.update({ lines })} />
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 border-t border-line bg-white px-5 py-3">
                <IssuesSummary issues={r.issues} />
                {!r.isConfirmed && <Button variant="secondary" size="sm" onClick={() => void r.save()} disabled={r.busy}>Guardar rascunho</Button>}
                <Button variant="primary" size="sm" onClick={() => void confirm()} disabled={r.blocking.length > 0} loading={r.busy}>
                  {r.isConfirmed ? "Guardar alterações" : "Confirmar"}
                </Button>
              </div>
            </>
          )}
        </section>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-navy-900/10">
          <div className="rounded-2xl border-2 border-dashed border-brand-500 bg-surface-card px-10 py-8 text-center shadow-pop">
            <p className="text-base font-semibold text-navy-900">Largue para ler as faturas</p>
          </div>
        </div>
      )}
    </div>
  );
}

function InboxRow({ invoice: i, selected, today, onSelect }: { invoice: FinanceInvoice; selected: boolean; today: string; onSelect: () => void }) {
  const issues = reviewIssues(i);
  const blocking = issues.some((x) => x.blocking);
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 border-b border-l-2 border-b-line-subtle px-4 py-3 text-left transition-colors ${selected ? "border-l-brand-500 bg-brand-50/60" : "border-l-transparent hover:bg-surface-soft/60"}`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-navy-900">{i.supplier.name || "Fornecedor por identificar"}</p>
        <p className="truncate text-xs text-ink-secondary">{i.number || "sem número"} · {dmy(i.issueDate)}</p>
        <p className="truncate text-xs"><DueLabel dueDate={i.dueDate} today={today} stillOpen={i.reviewStatus === "to_review" || outstandingCents(derivePaymentState({ totalCents: i.totalCents, bankMatchedCents: i.bankMatchedCents, manualPayment: i.manualPayment, dueDate: i.dueDate }, today)) > 0} /></p>
        <div className="mt-1.5">
          {i.reviewStatus === "to_review" ? (
            <StatusBadge tone={blocking ? "danger" : issues.length > 0 ? "warning" : "success"}>{blocking ? "A corrigir" : issues.length > 0 ? "Com avisos" : "Pronta"}</StatusBadge>
          ) : (
            <PaymentStateBadge state={derivePaymentState({ totalCents: i.totalCents, bankMatchedCents: i.bankMatchedCents, manualPayment: i.manualPayment, dueDate: i.dueDate }, today)} />
          )}
        </div>
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-navy-900">{eur(i.totalCents)}</span>
    </button>
  );
}
