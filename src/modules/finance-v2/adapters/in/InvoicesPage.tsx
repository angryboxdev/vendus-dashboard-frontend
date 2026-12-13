import { paymentStateOf } from "../../domain/services/invoice-sheet.ts";
import { useMemo, useRef, useState, type DragEvent } from "react";
import { GLASS_CARD } from "./glass.ts";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertBanner,
  AppIcon,
  Button,
  DropdownMenu,
  EmptyState,
  IconCalendar,
  IconCheck,
  IconChevronDown,
  PageShell,
  SearchInput,
  Skeleton,
  TABLE,
  TD,
  TH,
  THEAD,
  TR,
  Tabs,
} from "../../../../components/ui/index.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { inPeriod, periodLabel, shiftPeriod, type Period } from "../../domain/entities/period.ts";
import { outstandingCents } from "../../domain/entities/payment-state.ts";
import { needsAttention, RECEIVED_STATUS_LABEL, ACCEPTED_TYPES, type ReceivedDocument } from "../../domain/entities/received-document.ts";
import { reviewIssues } from "../../domain/services/review.ts";
import { batchExclusion } from "../../domain/services/batch-confirm.ts";
import { BatchConfirmDialog } from "./BatchConfirmDialog.tsx";
import { OriginIcon } from "./OriginIcon.tsx";
import { useBatchRun, type BatchRunState } from "./use-batch-run.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { READ_SOURCE_LABEL, dmy, eur, shortName, todayYmd, weekdayShort } from "./format.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";
import { DueLabel } from "./DueLabel.tsx";
import { dueLabel, dueUrgency } from "../../domain/entities/due-date.ts";
import { sortByArrival } from "../../domain/services/review.ts";
import { PeriodSelector } from "./PeriodSelector.tsx";
import { usePeriod } from "./period-context.tsx";
import { useFinanceData } from "./use-finance-data.ts";
import { PhotoCheckDialog } from "./PhotoCheckDialog.tsx";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import { useSubmitFiles } from "./use-submit-files.ts";
import { usePayables } from "./use-payables.ts";
import { PaymentCalendarView } from "./calendar/PaymentCalendarView.tsx";
import { PayDialog } from "./PayDialog.tsx";
import type { PayableItem } from "../../domain/services/payables.ts";
import { defaultDir, periodDate, sortInvoices, type InvoiceSortKey, type PeriodBasis, type SortDir } from "../../domain/services/invoice-list.ts";

type Tab = "review" | "all";
type PaymentFilter = "all" | "open" | "paid";
type Display = "list" | "calendar";

/**
 * Faturas = registo de documentos (Q13): «Por rever» (caixa de entrada da leitura) e «Todas».
 * O «A pagar» e o banco vivem noutras páginas.
 */
export function InvoicesPage() {
  const mod = useFinanceV2Module();
  const navigate = useNavigate();
  const { invoices, documents, categories, loading } = useFinanceData();
  const { period, setPeriod } = usePeriod();
  const { submit, submitPhoto, submitPhotos, feedback, clearFeedback } = useSubmitFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  // «Escolher fotografia» (2026-12-13): uma fotografia já tirada, da galeria ou dos ficheiros.
  const galleryInput = useRef<HTMLInputElement>(null);
  // Uma fotografia de cada vez passa pela verificação do QR da AT antes de ser enviada.
  const [photo, setPhoto] = useState<IncomingFile | null>(null);
  const pickPhotos = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 1) setPhoto({ name: files[0]!.name, type: files[0]!.type, size: files[0]!.size, handle: files[0]! });
    else if (files.length > 1) void submitPhotos(files);
  };
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  // Abre em «Por pagar» (pedido de 2026-12-10).
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("open");
  // Ordenar por qualquer coluna (pedido de 2026-12-04); «Lançada em» = ordem de lançamento.
  const [sort, setSort] = useState<{ key: InvoiceSortKey; dir: SortDir }>({ key: "issueDate", dir: "desc" });
  const [basis, setBasis] = useState<PeriodBasis>("issue");
  const sortBy = (key: InvoiceSortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: defaultDir(key) }));
    // Quem ordena pelo lançamento quer ver o que entrou agora, mesmo que a fatura seja antiga.
    if (key === "launched") setBasis("launched");
  };
  // «Lista | Calendário» (2026-12-04): o calendário mostra as faturas pelo vencimento.
  const [display, setDisplay] = useState<Display>("list");
  const [paying, setPaying] = useState<PayableItem[] | null>(null);
  const payables = usePayables();

  // O lote em curso sai logo de «Por rever» (confirma em segundo plano).
  const batch = useBatchRun();
  const hiddenKey = [...batch.hidden].join(",");
  const toReview = useMemo(() => {
    const hidden = new Set(hiddenKey ? hiddenKey.split(",") : []);
    return sortByArrival(invoices.filter((i) => i.reviewStatus === "to_review" && !hidden.has(i.id)));
  }, [invoices, hiddenKey]);
  const attention = useMemo(() => documents.filter(needsAttention), [documents]);
  // «Rever todas»: faturas com linhas ainda a ler ficam de fora; as linhas sem categoria podem
  // ganhar a sugestão ao preparar, por isso contam para mostrar o botão (o número exato sai na janela).
  const pendingLines = useMemo(() => new Set(documents.filter((d) => d.status === "ready" && d.linesPending && d.invoiceId).map((d) => d.invoiceId!)), [documents]);
  const batchCount = useMemo(() => toReview.filter((i) => [null, "lines_uncategorized"].includes(batchExclusion(i, { pendingLines, all: invoices }))).length, [toReview, pendingLines, invoices]);
  const [batchOpen, setBatchOpen] = useState(false);
  // Abre sempre em «Todas» (pedido de 2026-12-10); «Por rever» mostra o número e abre-se com um clique.
  // O separador fica no URL (?tab=todas | por-rever) para se poder ligar diretamente a ele.
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const tab: Tab = tabParam === "todas" ? "all" : tabParam === "por-rever" ? "review" : "all";
  const setTab = (t: Tab) => setParams((p) => { p.set("tab", t === "all" ? "todas" : "por-rever"); return p; }, { replace: true });
  const today = todayYmd();
  const categoryName = (id: string | null, lines: FinanceInvoice["lines"] = []) => {
    if (id) return categories.find((c) => c.id === id)?.name ?? "—";
    const fromLines = new Set(lines.map((l) => l.categoryId).filter(Boolean));
    if (fromLines.size > 1) return "Várias categorias";
    if (fromLines.size === 1) return categories.find((c) => c.id === [...fromLines][0])?.name ?? "—";
    return "—";
  };

  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((i) => i.reviewStatus === "confirmed" && inPeriod(period, periodDate(i, basis)))
      .filter((i) => !q || i.supplier.name.toLowerCase().includes(q) || i.number.toLowerCase().includes(q) || (i.supplier.nif ?? "").includes(q))
      .map((i) => ({ invoice: i, state: paymentStateOf(i, today) }))
      .filter(({ state }) => paymentFilter === "all" || (paymentFilter === "open" ? outstandingCents(state) > 0 : outstandingCents(state) === 0));
  }, [invoices, period, search, paymentFilter, today, basis]);
  const sorted = useMemo(() => sortInvoices(listed, sort.key, sort.dir), [listed, sort]);
  const totalListed = listed.reduce((s, r) => s + r.invoice.totalCents, 0);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (mod.dataMode === "real") return;
    void submit(e.dataTransfer.files);
  };

  return (
    <div
      className="relative"
      onDragEnter={(e) => { if (mod.dataMode !== "real" && e.dataTransfer.types.includes("Files")) setDragging(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      <input ref={fileInput} type="file" multiple accept={ACCEPTED_TYPES.join(",")} className="hidden" onChange={(e) => { void submit(e.target.files); e.target.value = ""; }} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pickPhotos(e.target.files); e.target.value = ""; }} />
      <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { pickPhotos(e.target.files); e.target.value = ""; }} />
      <PhotoCheckDialog
        file={photo}
        onClose={() => setPhoto(null)}
        onSend={(prepared) => { setPhoto(null); void submitPhoto(prepared); }}
        onRetake={() => { setPhoto(null); cameraInput.current?.click(); }}
      />
      <PageShell
        title="Faturas"
        description="Os documentos dos seus fornecedores. Arraste ficheiros para qualquer ponto desta página."
        actions={
          mod.dataMode === "real" ? (
            <span className="text-xs text-ink-muted">Só leitura com dados reais</span>
          ) : (
            <>
              <Button variant="secondary" icon={<AppIcon name="camera" size={16} />} onClick={() => cameraInput.current?.click()}>Tirar fotografia</Button>
              <Button variant="secondary" icon={<AppIcon name="gallery" size={16} />} onClick={() => galleryInput.current?.click()}>Escolher fotografia</Button>
              <Button variant="primary" icon={<AppIcon name="upload" size={16} />} onClick={() => fileInput.current?.click()}>Adicionar faturas</Button>
            </>
          )
        }
        tabs={
          <Tabs<Tab>
            label="Faturas"
            value={tab}
            onChange={setTab}
            items={[
              { key: "review", label: "Por rever", count: toReview.length },
              { key: "all", label: "Todas" },
            ]}
          />
        }
      >

        {feedback?.error && (
          <AlertBanner tone="danger" title="Os ficheiros não foram enviados" action={<Button size="sm" variant="tertiary" onClick={clearFeedback}>Fechar</Button>}>
            <p>{feedback.error}</p>
          </AlertBanner>
        )}
        {feedback && !feedback.error && (feedback.rejected.length > 0 || feedback.truncated) && (
          <AlertBanner tone="warning" title={`${feedback.sent} ${feedback.sent === 1 ? "ficheiro enviado" : "ficheiros enviados"} para leitura`} action={<Button size="sm" variant="tertiary" onClick={clearFeedback}>Fechar</Button>}>
            {feedback.truncated && <p>Só são lidos 50 ficheiros de cada vez — envie os restantes a seguir.</p>}
            {feedback.rejected.map((r) => (
              <p key={r.fileName}>«{r.fileName}»: {r.message ?? (r.reason === "type" ? "só PDF, JPG ou PNG." : r.reason === "size" ? "maior que 20 MB." : "não foi aceite.")}</p>
            ))}
          </AlertBanner>
        )}

        <BatchRunBanner state={batch.state} onDismiss={batch.dismiss} invoices={invoices} />
        {tab === "review" && (
          <ReviewInbox
            loading={loading}
            invoices={toReview}
            attention={attention}
            categoryName={categoryName}
            onOpen={(id) => navigate(mod.paths.review(id))}
            onRetry={(id) => void mod.retryReading.execute(id)}
            onManual={async (id) => navigate(mod.paths.review(await mod.startManualEntry.execute(id)))}
            onAdd={() => fileInput.current?.click()}
            batchCount={batch.state.running ? 0 : batchCount}
            onBatch={() => setBatchOpen(true)}
          />
        )}
        {batchOpen && (
          <BatchConfirmDialog
            pendingLines={pendingLines}
            categories={categories}
            onClose={() => setBatchOpen(false)}
            onConfirm={(ids) => {
              batch.start(ids, pendingLines);
              setBatchOpen(false);
            }}
          />
        )}

        {tab === "all" && (
          <section className={GLASS_CARD}>
            {/*
              Barra reorganizada (2026-12-06, «tem muita informação»): em cima o período, a pesquisa e a
              forma de ver; por baixo, leve, o filtro de pagamento e a data que conta para o período (num
              menu, porque raramente muda).
            */}
            <div className="space-y-3 border-b border-line-subtle p-4">
              <div className="flex flex-wrap items-center gap-3">
                {display === "list" ? <PeriodSelector /> : <span className="text-sm text-ink-secondary">Faturas pelo vencimento</span>}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <SearchInput label="Pesquisar fornecedor, número ou NIF" className="w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
                  <GlassSegmented<Display>
                    label="Mostrar como"
                    size="sm"
                    value={display}
                    onChange={setDisplay}
                    items={[
                      { key: "list", label: <span className="inline-flex items-center gap-1.5" title="Lista"><AppIcon name="list" size={14} />Lista</span> },
                      { key: "calendar", label: <span className="inline-flex items-center gap-1.5" title="Calendário"><IconCalendar size={14} />Calendário</span> },
                    ]}
                  />
                </div>
              </div>
              {display === "list" && (
                <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
                  <div role="tablist" aria-label="Pagamento" className="flex items-center gap-1">
                    {([
                      { key: "all", label: "Todas" },
                      { key: "open", label: "Por pagar" },
                      { key: "paid", label: "Pagas" },
                    ] as const).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        role="tab"
                        aria-selected={paymentFilter === f.key}
                        onClick={() => setPaymentFilter(f.key)}
                        className={`rounded-lg px-2.5 py-1 text-sm transition-colors ${paymentFilter === f.key ? "bg-navy-900/5 font-semibold text-navy-900" : "text-ink-secondary hover:text-navy-900"}`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <DropdownMenu
                    label="Período pela"
                    className="ml-auto"
                    items={[
                      { label: "Data da fatura", onSelect: () => setBasis("issue"), ...(basis === "issue" ? { icon: <IconCheck size={14} /> } : {}) },
                      { label: "Data de lançamento", onSelect: () => setBasis("launched"), ...(basis === "launched" ? { icon: <IconCheck size={14} /> } : {}) },
                    ]}
                    trigger={({ open, toggle }) => (
                      <button type="button" onClick={toggle} aria-expanded={open} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-secondary hover:text-navy-900">
                        Período pela <span className="font-medium text-navy-900">{basis === "issue" ? "data da fatura" : "data de lançamento"}</span>
                        <IconChevronDown size={12} />
                      </button>
                    )}
                  />
                </div>
              )}
            </div>
            {display === "calendar" ? (
              <div className="p-4">
                {payables ? (
                  <PaymentCalendarView
                    // Faturas e recorrências (2026-12-06); as notas de crédito não vencem.
                    items={payables.items.filter((i) => i.kind !== "credit_note" && (!search.trim() || `${i.payeeName} ${i.reference}`.toLowerCase().includes(search.trim().toLowerCase())))}
                    today={payables.today}
                    // Abre no mês da lista; o mês navegado no calendário passa a ser o da lista (2026-12-10).
                    initialAnchor={anchorOfPeriod(period, payables.today)}
                    onAnchorChange={(a) => setPeriod({ kind: "month", year: Number(a.slice(0, 4)), index: Number(a.slice(5, 7)) })}
                    // Uma recorrência abre a página de Recorrências (ainda a anterior); o resto, a ficha da fatura.
                    onOpen={(i) => navigate(i.kind === "occurrence" ? "/financial/recurrences" : mod.paths.sheet(i.sourceId))}
                    onPay={setPaying}
                  />
                ) : (
                  <Skeleton className="h-64 w-full" />
                )}
              </div>
            ) : loading ? (
              <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : listed.length === 0 ? (
              <EmptyState
                title={`Sem faturas em ${periodLabel(period)}`}
                description="Mude o período ou adicione faturas."
                action={<Button size="sm" variant="secondary" onClick={() => setPeriod(shiftPeriod(period, -1))}>Ver {periodLabel(shiftPeriod(period, -1))}</Button>}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className={TABLE}>
                  <thead className={THEAD}>
                    <tr>
                      <SortTh label="Data" col="issueDate" sort={sort} onSort={sortBy} />
                      <SortTh label="Nº" col="launched" sort={sort} onSort={sortBy} title="Número de lançamento — a ordem em que as faturas entraram na app" />
                      <SortTh label="Fornecedor" col="supplier" sort={sort} onSort={sortBy} />
                      <SortTh label="Número" col="number" sort={sort} onSort={sortBy} />
                      <SortTh label="Vencimento" col="dueDate" sort={sort} onSort={sortBy} />
                      <th className={TH}>Categoria</th>
                      <SortTh label="Total" col="total" sort={sort} onSort={sortBy} align="right" />
                      <th className={TH}>Pagamento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map(({ invoice: i, state }) => (
                      <tr key={i.id} className={`${TR} cursor-pointer`} onClick={() => navigate(mod.paths.sheet(i.id), { state: { ids: sorted.map((x) => x.invoice.id) } })}>
                        {/* Data à frente: o dia em destaque e, pequeno, o dia da semana (2026-12-06). */}
                        <td className={`${TD} w-16 text-center`} title={dmy(i.issueDate)}>
                          <span className="block text-base font-semibold leading-5 tabular-nums text-navy-900">{+i.issueDate.slice(8, 10)}</span>
                          <span className="block whitespace-nowrap text-[11px] leading-4 text-ink-muted">{weekdayShort(i.issueDate, period.kind !== "month")}</span>
                        </td>
                        <td className={`${TD} w-14 whitespace-nowrap tabular-nums text-ink-muted`} title={`Lançada a ${dmy(i.origin.at.slice(0, 10))} às ${i.origin.at.slice(11, 16)}`}>
                          {i.entryNumber ?? "—"}
                        </td>
                        {/* Uma só linha: as 3 primeiras palavras e «…»; o nome inteiro ao passar o rato. */}
                        <td className={`${TD} whitespace-nowrap`} title={i.supplier.name}>
                          <span className="font-medium text-navy-900">{shortName(i.supplier.name)}</span>
                          {i.documentType === "credit_note" && <span className="ml-2 rounded-md bg-surface-soft px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary" title="Nota de crédito">NC</span>}
                        </td>
                        <td className={`${TD} whitespace-nowrap tabular-nums`}>{i.number}</td>
                        <td className={`${TD} tabular-nums`}>
                          {outstandingCents(state) > 0 && dueLabel(dueUrgency(i.dueDate, today)) ? (
                            <span className="flex flex-col"><span>{dmy(i.dueDate)}</span><span className="text-xs"><DueLabel dueDate={i.dueDate} today={today} /></span></span>
                          ) : dmy(i.dueDate)}
                        </td>
                        <td className={TD}>{categoryName(i.categoryId, i.lines)}</td>
                        <td className={`${TD} text-right tabular-nums`}>{eur(i.totalCents)}</td>
                        <td className={TD}><PaymentStateBadge state={state} /></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line">
                      <td className={`${TD} text-sm text-ink-secondary`} colSpan={6}>{listed.length} {listed.length === 1 ? "fatura" : "faturas"}</td>
                      <td className={`${TD} text-right font-semibold tabular-nums text-navy-900`}>{eur(totalListed)}</td>
                      <td className={TD} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        )}
        {/* Espaço para a barra de leitura não tapar a última linha. */}
        <div className="h-24" aria-hidden />
        {paying && payables && <PayDialog lines={paying} allItems={payables.items} today={payables.today} onClose={() => setPaying(null)} />}
      </PageShell>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-navy-900/10 p-6">
          <div className="rounded-2xl border-2 border-dashed border-brand-500 bg-surface-card px-10 py-8 text-center shadow-pop">
            <AppIcon name="upload" size={28} className="mx-auto text-brand-600" />
            <p className="mt-2 text-base font-semibold text-navy-900">Largue para ler as faturas</p>
            <p className="text-sm text-ink-secondary">PDF, JPG ou PNG · até 50 de uma vez</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Progresso e resultado de «Rever todas» (em segundo plano). */
function BatchRunBanner({ state, onDismiss, invoices }: { state: BatchRunState; onDismiss: () => void; invoices: FinanceInvoice[] }) {
  if (state.running) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-secondary" aria-live="polite">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent motion-reduce:animate-none" aria-hidden />
        A confirmar {state.done} de {state.ids.length}…
      </p>
    );
  }
  const close = <Button size="sm" variant="tertiary" onClick={onDismiss}>Fechar</Button>;
  if (state.error) return <AlertBanner tone="warning" title="Confirmação interrompida" action={close}>{state.error}</AlertBanner>;
  const r = state.result;
  if (!r) return null;
  const label = (id: string) => {
    const i = invoices.find((x) => x.id === id);
    return i ? `Nº ${i.entryNumber ?? "—"} ${i.supplier.name}` : "Uma fatura";
  };
  const n = r.confirmed.length;
  const problems = r.failed.length + r.skipped.length;
  return (
    <AlertBanner tone={problems ? "warning" : "success"} title={`${n} ${n === 1 ? "fatura confirmada" : "faturas confirmadas"}`} action={close}>
      {r.failed.map((f) => (
        <p key={f.id}>{label(f.id)}: {f.message} — ficou em «Por rever».</p>
      ))}
      {r.skipped.length > 0 && <p>{r.skipped.length === 1 ? "1 mudou" : `${r.skipped.length} mudaram`} entretanto e {r.skipped.length === 1 ? "ficou" : "ficaram"} em «Por rever».</p>}
    </AlertBanner>
  );
}

function ReviewInbox({
  loading,
  invoices,
  attention,
  categoryName,
  onOpen,
  onRetry,
  onManual,
  onAdd,
  batchCount,
  onBatch,
}: {
  loading: boolean;
  invoices: FinanceInvoice[];
  attention: ReceivedDocument[];
  categoryName: (id: string | null, lines?: FinanceInvoice["lines"]) => string;
  onOpen: (id: string) => void;
  onRetry: (docId: string) => void;
  onManual: (docId: string) => void;
  onAdd: () => void;
  /** Quantas podem entrar em «Rever todas» (o número exato sai ao preparar). */
  batchCount: number;
  onBatch: () => void;
}) {
  if (loading) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>;

  return (
    <div className="space-y-4">
      {attention.length > 0 && (
        <section className={GLASS_CARD}>
          <h2 className="border-b border-line-subtle px-4 py-3 text-sm font-semibold text-navy-900">Precisam de atenção</h2>
          <ul>
            {attention.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 border-b border-line-subtle px-4 py-3 last:border-0">
                {/* No telemóvel o texto ocupa a linha toda e os botões passam para baixo. */}
                <div className="min-w-0 flex-[1_1_16rem]">
                  <p className="truncate text-sm font-medium text-ink">{d.fileName}</p>
                  <p className="text-xs text-amber-700">{RECEIVED_STATUS_LABEL[d.status]} — {d.errorMessage}</p>
                </div>
                {d.status === "read_error" && <Button size="sm" variant="secondary" icon={<AppIcon name="retry" size={14} />} onClick={() => onRetry(d.id)}>Tentar de novo</Button>}
                <Button size="sm" variant="tertiary" onClick={() => onManual(d.id)}>Lançar à mão</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {invoices.length === 0 ? (
        <section className={GLASS_CARD}>
          <EmptyState
            title="Nada por rever"
            description="Quando adicionar faturas ou elas chegarem por email, aparecem aqui depois de lidas."
            action={<Button variant="primary" icon={<AppIcon name="upload" size={16} />} onClick={onAdd}>Adicionar faturas</Button>}
          />
        </section>
      ) : (
        <section className={GLASS_CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3">
            <p className="text-sm text-ink-secondary">{invoices.length} {invoices.length === 1 ? "fatura lida, à espera" : "faturas lidas, à espera"} de confirmação</p>
            <div className="flex flex-wrap items-center gap-2">
              {/* «Rever todas» (2026-12-10): confirma de uma vez só as 100% prontas; a janela diz porque ficam as outras. */}
              <Button variant="primary" size="sm" icon={<IconCheck size={14} />} onClick={onBatch}>
                Rever todas{batchCount > 0 ? ` (${batchCount} ${batchCount === 1 ? "pronta" : "prontas"})` : ""}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onOpen(invoices[0]!.id)}>Uma a uma</Button>
            </div>
          </div>
          <ul>
            {invoices.map((i) => {
              const issues = reviewIssues(i);
              const blocking = issues.filter((x) => x.blocking).length;
              const warnings = issues.length - blocking;
              return (
                <li key={i.id}>
                  <button type="button" onClick={() => onOpen(i.id)} className="flex w-full flex-wrap items-center gap-4 border-b border-line-subtle px-4 py-3 text-left transition-colors last:border-0 hover:bg-surface-soft/60 focus-visible:bg-surface-soft focus-visible:outline-none">
                    {/* Nº de lançamento: o mesmo antes e depois de confirmar (decisão de 2026-12-05). */}
                    <span className="w-10 shrink-0 text-sm tabular-nums text-ink-muted" title="Número de lançamento">{i.entryNumber ?? "—"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-navy-900">
                        <OriginIcon channel={i.origin.channel} />
                        <span className="truncate">{i.supplier.name || "Fornecedor por identificar"}</span>
                        {i.supplier.id === null && i.supplier.name ? <span className="shrink-0 text-xs font-normal text-ink-muted">novo</span> : null}
                      </p>
                      <p className="text-xs text-ink-secondary">{i.number || "sem número"} · {dmy(i.issueDate)} · {categoryName(i.categoryId, i.lines)} · <DueLabel dueDate={i.dueDate} today={todayYmd()} /></p>
                    </div>
                    <span className="hidden rounded-md bg-surface-soft px-2 py-0.5 text-xs text-ink-secondary sm:inline">{READ_SOURCE_LABEL[i.readSource]}</span>
                    {blocking > 0 ? (
                      <span className="text-xs font-medium text-red-700">{blocking} a corrigir</span>
                    ) : warnings > 0 ? (
                      <span className="text-xs font-medium text-amber-700">{warnings} {warnings === 1 ? "aviso" : "avisos"}</span>
                    ) : (
                      <span className="text-xs font-medium text-emerald-700">Pronta</span>
                    )}
                    <span className="w-24 text-right text-sm font-semibold tabular-nums text-navy-900">{eur(i.totalCents)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Cabeçalho que ordena: clicar escolhe a coluna; clicar outra vez inverte. */
function SortTh({ label, col, sort, onSort, align, title }: { label: string; col: InvoiceSortKey; sort: { key: InvoiceSortKey; dir: SortDir }; onSort: (k: InvoiceSortKey) => void; align?: "right"; title?: string }) {
  const active = sort.key === col;
  return (
    <th title={title} className={`${TH} ${align === "right" ? "text-right" : ""}`} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(col)} className={`inline-flex items-center gap-1 hover:text-navy-900 ${active ? "text-navy-900" : ""}`}>
        {label}
        <span aria-hidden className={active ? "" : "opacity-30"}>{active && sort.dir === "asc" ? "↑" : "↓"}</span>
      </button>
    </th>
  );
}

/** Dia em que o calendário abre para o período da lista: hoje, se estiver nele; senão o dia 1 do primeiro mês. */
function anchorOfPeriod(period: Period, today: string): string {
  const firstMonth = period.kind === "month" ? period.index : period.kind === "quarter" ? (period.index - 1) * 3 + 1 : 1;
  const months = period.kind === "month" ? 1 : period.kind === "quarter" ? 3 : 12;
  const ty = Number(today.slice(0, 4));
  const tm = Number(today.slice(5, 7));
  if (ty === period.year && tm >= firstMonth && tm < firstMonth + months) return today;
  return `${period.year}-${String(firstMonth).padStart(2, "0")}-01`;
}
