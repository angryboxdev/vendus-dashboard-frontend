import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertBanner, Button, DropdownMenu, EmptyState, IconChevronDown, IconPlus, IconChevronLeft, IconChevronRight, IconRepeat, PageShell, Skeleton, StatusBadge, Tabs, type StatusTone } from "../../../../components/ui/index.ts";
import { OCCURRENCE_STATUS_LABEL, RECURRENCE_KIND_LABEL, RECURRENCE_STATUS_LABEL, type OccurrenceStatus, type RecurrenceContract, type RecurrenceDraft, type RecurrenceStatus } from "../../domain/entities/recurrence.ts";
import { draftFromContract, emptyRecurrenceDraft } from "../../domain/services/recurrence-form.ts";
import { RecurrenceFormDrawer } from "./RecurrenceFormDrawer.tsx";
import { shiftMonth, type RecurrenceMonth, type RecurrenceMonthRow } from "../../domain/services/recurrence-month.ts";
import { groupSalaries, type EstimateSuggestion, type MonthItem } from "../../domain/services/recurrence-insights.ts";
import type { PayableItem } from "../../domain/services/payables.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { dmy, eur, shortName, todayYmd, weekdayShort } from "./format.ts";
import { GLASS_CARD } from "./glass.ts";
import { PayDialog } from "./PayDialog.tsx";
import { useFinanceData } from "./use-finance-data.ts";
import { usePayables } from "./use-payables.ts";
import { LEGACY_RECURRENCES } from "./routes.ts";
// Empréstimos (módulo loans): a prestação é uma recorrência — abre-se e cria-se a partir daqui.
import { useOptionalLoansModule } from "../../../loans/loans.module.tsx";
import { LoanDetailScreen } from "../../../loans/adapters/in/LoanDetailScreen.tsx";
import { NewLoanDrawer } from "../../../loans/adapters/in/NewLoanDrawer.tsx";
import { useLoanRecurrences } from "../../../loans/adapters/in/use-loans.ts";


const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const monthLabel = (p: string) => `${MONTHS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`;

const STEP_TONE: Record<OccurrenceStatus, StatusTone> = { forecast: "neutral", awaiting_invoice: "warning", invoice_linked: "neutral", paid: "success", cancelled: "neutral" };
const CONTRACT_TONE: Record<RecurrenceStatus, StatusTone> = { active: "success", paused: "warning", closed: "neutral" };

/** Colunas fixas iguais em todas as linhas (regra do projeto): Dia | Quem | Categoria | Previsto | Real | Estado | Ação. */
const MONTH_ROW = "grid grid-cols-[56px_minmax(0,1.6fr)_minmax(0,1fr)_110px_110px_150px_190px] items-center divide-x divide-line-subtle/70";
const ALL_ROW = "grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_120px_70px_120px_150px] items-center divide-x divide-line-subtle/70";

type Tab = "month" | "all";

/**
 * Recorrências no novo desenho (fase 1, 2026-12-06): «Este mês» como lista de tarefas (progresso, pagar
 * e associar a fatura que chegou com um clique) e «Todas» (os contratos). Fase 2: criar e editar no
 * formulário novo (`RecurrenceFormDrawer`); o histórico de pagamentos ainda abre na página anterior.
 */
export function RecurrencesPage() {
  const [tab, setTab] = useState<Tab>("month");
  const [period, setPeriod] = useState(() => todayYmd().slice(0, 7));
  // Formulário (fase 2): nova ou a editar.
  const [form, setForm] = useState<{ contract: RecurrenceContract | null; initial: RecurrenceDraft } | null>(null);
  const edit = (c: RecurrenceContract) => setForm({ contract: c, initial: draftFromContract(c) });
  const newRecurrence = () => setForm({ contract: null, initial: emptyRecurrenceDraft(todayYmd()) });
  // Empréstimos: só com o módulo loans por cima (na app); nos testes das Recorrências fica tudo como antes.
  const loans = useOptionalLoansModule();
  const [loansVersion, setLoansVersion] = useState(0);
  const loanByRecurrence = useLoanRecurrences(loansVersion);
  const [loanId, setLoanId] = useState<string | null>(null);
  const [newLoan, setNewLoan] = useState(false);
  if (loanId) return <LoanDetailScreen id={loanId} onBack={() => setLoanId(null)} />;
  return (
    <>
    <PageShell
      title="Recorrências"
      description="Os pagamentos que se repetem: renda, energia, salários, serviços."
      actions={
        <>
          <Link to={LEGACY_RECURRENCES.month(period)} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Página anterior</Link>
          {loans ? (
            <DropdownMenu
              portal
              label="Nova recorrência"
              items={[
                { label: "Recorrência", hint: "Renda, energia, salários, serviços…", onSelect: newRecurrence },
                { label: "Empréstimo (a partir do contrato)", hint: "Plano, prestações repartidas em capital e juros", onSelect: () => setNewLoan(true) },
              ]}
              trigger={({ toggle }) => <Button variant="primary" icon={<IconPlus size={16} />} onClick={toggle}>Nova recorrência</Button>}
            />
          ) : (
            <Button variant="primary" icon={<IconPlus size={16} />} onClick={newRecurrence}>Nova recorrência</Button>
          )}
        </>
      }
      tabs={<Tabs<Tab> label="Recorrências" value={tab} onChange={setTab} items={[{ key: "month", label: "Este mês" }, { key: "all", label: "Todas" }]} />}
    >
      {tab === "month" ? <MonthView period={period} onPeriod={setPeriod} onEdit={edit} /> : <AllView onEdit={edit} loanByRecurrence={loanByRecurrence} onOpenLoan={setLoanId} />}
    </PageShell>
    {form && <RecurrenceFormDrawer key={form.contract?.id ?? "new"} contract={form.contract} initial={form.initial} onClose={() => setForm(null)} />}
    {loans && (
      <NewLoanDrawer
        open={newLoan}
        onClose={() => setNewLoan(false)}
        onCreated={(id) => {
          setNewLoan(false);
          setLoansVersion((v) => v + 1);
          setLoanId(id);
        }}
      />
    )}
    </>
  );
}

function useReload<T>(load: () => Promise<T>): { value: T | null; error: boolean } {
  const mod = useFinanceV2Module();
  const [state, setState] = useState<{ value: T | null; error: boolean }>({ value: null, error: false });
  useEffect(() => {
    let alive = true;
    const run = () => void load().then((value) => alive && setState({ value, error: false }), () => alive && setState((s) => ({ ...s, error: true })));
    run();
    const off = mod.subscribeRecurrences(run);
    return () => {
      alive = false;
      off();
    };
  }, [mod, load]);
  return state;
}

function MonthView({ period, onPeriod, onEdit }: { period: string; onPeriod: (p: string) => void; onEdit: (c: RecurrenceContract) => void }) {
  const mod = useFinanceV2Module();
  const navigate = useNavigate();
  const { categories } = useFinanceData();
  const payables = usePayables();
  const load = useCallback(() => mod.getRecurrenceMonth.execute(period), [mod, period]);
  const { value: month, error } = useReload<RecurrenceMonth>(load);
  const shown = month?.period === period ? month : null;
  const [paying, setPaying] = useState<PayableItem[] | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [salariesOpen, setSalariesOpen] = useState(false);
  // «Associar fatura»: escolher à mão uma fatura do fornecedor, de qualquer mês (rendas pagas fora do prazo).
  const [picking, setPicking] = useState<string | null>(null);

  const itemFor = useMemo(() => {
    const by = new Map((payables?.items ?? []).map((i) => [i.key, i]));
    return (occId: string) => by.get(`occurrence:${occId}`) ?? null;
  }, [payables]);
  const categoryName = (id: string | null) => (id ? (categories.find((c) => c.id === id)?.name ?? "—") : "—");

  const link = async (row: RecurrenceMonthRow, invoiceId = row.suggestion?.id) => {
    if (!invoiceId) return;
    setLinking(row.occurrence.id);
    setLinkError(null);
    try {
      await mod.linkOccurrenceInvoice.execute(row.occurrence.id, invoiceId);
      setPicking(null);
    } catch (e) {
      setLinkError(e instanceof Error && e.message ? e.message : "Não foi possível associar a fatura.");
    } finally {
      setLinking(null);
    }
  };


  // Uma linha do mês (também dentro do grupo dos salários, ligeiramente recuada).
  const renderRow = (r: RecurrenceMonthRow, nested: boolean) => {
    const o = r.occurrence;
    const item = itemFor(o.id);
    const canPay = !!item && item.openCents > 0 && o.status !== "paid" && o.status !== "cancelled";
    return (
                <li key={o.id} className={`${o.status === "cancelled" ? "opacity-50" : ""} ${nested ? "bg-surface-soft/30" : ""}`}>
                  <div className={`${MONTH_ROW} text-sm`}>
                    <span className="py-2 text-center" title={dmy(o.dueDate)}>
                      <span className="block text-base font-semibold leading-5 tabular-nums text-navy-900">{+o.dueDate.slice(8, 10)}</span>
                      <span className="block text-[11px] leading-4 text-ink-muted">{weekdayShort(o.dueDate)}</span>
                    </span>
                    <button type="button" className="min-w-0 px-3 py-2 text-left" onClick={() => (r.contract ? onEdit(r.contract) : navigate(LEGACY_RECURRENCES.detail(o.recurrenceId)))} title={`${r.contract?.name ?? ""} · ${r.payeeName}`}>
                      <span className="flex min-w-0 items-center gap-1.5 font-medium text-navy-900 hover:underline">
                        <IconRepeat size={12} className="shrink-0 text-ink-muted" aria-hidden />
                        <span className="truncate">{r.contract?.name ?? "Recorrência"}</span>
                      </span>
                      <span className="block truncate text-xs text-ink-secondary">{shortName(r.payeeName)}{r.contract ? ` · ${RECURRENCE_KIND_LABEL[r.contract.kind]}` : ""}</span>
                    </button>
                    <span className="truncate px-3 py-2 text-ink-secondary">{categoryName(r.contract?.categoryId ?? null)}</span>
                    <span className="px-3 py-2 text-right tabular-nums text-ink-secondary">{eur(o.estimatedCents)}</span>
                    <span className="px-3 py-2 text-right font-semibold tabular-nums text-navy-900">{o.realCents === null ? "—" : eur(o.realCents)}</span>
                    <span className="flex flex-col items-start gap-0.5 px-3 py-2">
                      <StatusBadge tone={r.overdue ? "danger" : STEP_TONE[o.status]}>{r.overdue ? "Em atraso" : OCCURRENCE_STATUS_LABEL[o.status]}</StatusBadge>
                      {r.overdue && <span className="pl-1 text-xs text-ink-muted">{OCCURRENCE_STATUS_LABEL[o.status].toLowerCase()}</span>}
                    </span>
                    <span className="flex justify-end gap-1.5 px-3 py-2">
                      {r.candidates.length > 0 && (
                        <Button size="sm" variant="tertiary" aria-expanded={picking === o.id} onClick={() => setPicking(picking === o.id ? null : o.id)}>Fatura</Button>
                      )}
                      {canPay && <Button size="sm" variant="secondary" onClick={() => setPaying([item])}>Pagar</Button>}
                    </span>
                  </div>
                  {r.suggestion && (
                    // A fatura que chegou: associa-se com um clique (antes escrevia-se o ID à mão).
                    <div className="flex flex-wrap items-center gap-3 border-t border-dashed border-line-subtle bg-brand-50/40 px-4 py-2 text-sm">
                      <span className="min-w-0 flex-1 text-ink">
                        Chegou a <span className="font-medium">{r.suggestion.number}</span> de {shortName(r.suggestion.supplier.name)}, {dmy(r.suggestion.issueDate)} · <span className="font-semibold tabular-nums">{eur(r.suggestion.totalCents)}</span>
                        {Math.abs(r.suggestion.totalCents - o.estimatedCents) > 0 && <span className="text-ink-muted"> (previsto {eur(o.estimatedCents)})</span>}
                      </span>
                      <Button size="sm" variant="primary" loading={linking === o.id} onClick={() => void link(r)}>Associar</Button>
                    </div>
                  )}
                  {picking === o.id && (
                    <div className="border-t border-dashed border-line-subtle bg-surface-soft/40 px-4 py-2 text-sm" aria-label={`Faturas de ${r.payeeName}`}>
                      <p className="pb-1 text-xs text-ink-secondary">Faturas de {shortName(r.payeeName)} ainda sem recorrência — de qualquer mês (ex.: renda paga fora do prazo).</p>
                      <ul className="divide-y divide-line-subtle/70">
                        {r.candidates.map((inv) => (
                          <li key={inv.id} className="grid grid-cols-[minmax(0,1fr)_100px_110px_90px] items-center gap-2 py-1.5">
                            <span className="truncate font-medium text-navy-900">{inv.number}</span>
                            <span className="tabular-nums text-ink-secondary">{dmy(inv.issueDate)}</span>
                            <span className="text-right font-semibold tabular-nums text-navy-900">{eur(inv.totalCents)}</span>
                            <span className="text-right"><Button size="sm" variant="primary" loading={linking === o.id} onClick={() => void link(r, inv.id)}>Associar</Button></span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
    );
  };

  return (
    <div className="space-y-4">
      <section className={`${GLASS_CARD} flex flex-wrap items-center gap-4 p-4`}>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Mês anterior" onClick={() => onPeriod(shiftMonth(period, -1))} className="rounded-lg p-1.5 hover:bg-surface-soft"><IconChevronLeft size={16} /></button>
          <h2 className="min-w-40 text-center text-sm font-semibold capitalize text-navy-900">{monthLabel(period)}</h2>
          <button type="button" aria-label="Mês seguinte" onClick={() => onPeriod(shiftMonth(period, 1))} className="rounded-lg p-1.5 hover:bg-surface-soft"><IconChevronRight size={16} /></button>
        </div>
        {shown && shown.progress.total > 0 && <Progress progress={shown.progress} />}
      </section>

      {shown && <Insights month={shown} onEdit={onEdit} />}

      {linkError && <AlertBanner tone="danger" title="A fatura não foi associada" action={<Button size="sm" variant="tertiary" onClick={() => setLinkError(null)}>Fechar</Button>}>{linkError}</AlertBanner>}
      {error && !shown && <AlertBanner tone="warning" title="Não foi possível ler as recorrências">Tente de novo daqui a pouco.</AlertBanner>}

      {!shown && !error ? (
        <div className="space-y-2">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>
      ) : shown && shown.rows.length === 0 ? (
        <section className={GLASS_CARD}><EmptyState title={`Sem recorrências em ${monthLabel(period)}`} description="As recorrências ativas geram um pagamento por mês." /></section>
      ) : shown ? (
        <section className={`${GLASS_CARD} overflow-x-auto`} aria-label="Pagamentos recorrentes do mês">
          <div className={`${MONTH_ROW} min-w-[860px] border-b border-line-subtle text-xs font-medium text-ink-secondary`}>
            <span className="px-3 py-2 text-center">Dia</span>
            <span className="px-3 py-2">Recorrência</span>
            <span className="px-3 py-2">Categoria</span>
            <span className="px-3 py-2 text-right">Previsto</span>
            <span className="px-3 py-2 text-right">Real</span>
            <span className="px-3 py-2">Estado</span>
            <span className="px-3 py-2" />
          </div>
          <ul className="min-w-[860px] divide-y divide-line-subtle">
            {groupSalaries(shown.rows).map((item) =>
              item.type === "row" ? (
                renderRow(item.row, false)
              ) : (
                <SalaryGroup key="salaries" group={item} open={salariesOpen} onToggle={() => setSalariesOpen(!salariesOpen)}>
                  {item.rows.map((r) => renderRow(r, true))}
                </SalaryGroup>
              ),
            )}
          </ul>
        </section>
      ) : null}

      {paying && payables && <PayDialog lines={paying} allItems={payables.items} today={payables.today} onClose={() => setPaying(null)} />}
    </div>
  );
}

function Progress({ progress }: { progress: RecurrenceMonth["progress"] }) {
  const pct = progress.totalCents > 0 ? Math.round((progress.paidCents / progress.totalCents) * 100) : 0;
  return (
    <div className="flex min-w-64 flex-1 items-center gap-3" aria-label="Progresso do mês">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <span className="whitespace-nowrap text-sm text-ink-secondary">
        <span className="font-semibold text-navy-900">{progress.paid} de {progress.total}</span> pagas · <span className="tabular-nums">{eur(progress.paidCents)}</span> de <span className="tabular-nums">{eur(progress.totalCents)}</span>
      </span>
    </div>
  );
}

function AllView({ onEdit, loanByRecurrence, onOpenLoan }: { onEdit: (c: RecurrenceContract) => void; loanByRecurrence: Map<string, string>; onOpenLoan: (loanId: string) => void }) {
  const mod = useFinanceV2Module();
  const { categories } = useFinanceData();
  const load = useCallback(() => mod.listRecurrences.execute(), [mod]);
  const { value: list, error } = useReload<RecurrenceContract[]>(load);
  const categoryName = (id: string | null) => (id ? (categories.find((c) => c.id === id)?.name ?? "—") : "—");
  if (error && !list) return <AlertBanner tone="warning" title="Não foi possível ler as recorrências">Tente de novo daqui a pouco.</AlertBanner>;
  if (!list) return <div className="space-y-2">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>;
  if (list.length === 0) return <section className={GLASS_CARD}><EmptyState title="Ainda não há recorrências" description="Crie a primeira com «Nova recorrência»." /></section>;
  return (
    <section className={`${GLASS_CARD} overflow-x-auto`} aria-label="Todas as recorrências">
      <div className={`${ALL_ROW} min-w-[860px] border-b border-line-subtle text-xs font-medium text-ink-secondary`}>
        <span className="px-3 py-2">Recorrência</span>
        <span className="px-3 py-2">Fornecedor</span>
        <span className="px-3 py-2">Categoria</span>
        <span className="px-3 py-2 text-right">Valor habitual</span>
        <span className="px-3 py-2 text-center">Dia</span>
        <span className="px-3 py-2">Estado</span>
        <span className="px-3 py-2">Desde · até</span>
      </div>
      <ul className="min-w-[860px] divide-y divide-line-subtle">
        {list.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => (loanByRecurrence.has(c.id) ? onOpenLoan(loanByRecurrence.get(c.id)!) : onEdit(c))} className={`${ALL_ROW} w-full text-left text-sm hover:bg-surface-soft/60 ${c.status === "closed" ? "opacity-60" : ""}`}>
              <span className="min-w-0 px-3 py-2">
                <span className="flex items-center gap-2 truncate font-medium text-navy-900">
                  {c.name}
                  {loanByRecurrence.has(c.id) && <StatusBadge tone="neutral">Empréstimo</StatusBadge>}
                </span>
                <span className="block truncate text-xs text-ink-secondary">{loanByRecurrence.has(c.id) ? "Plano, capital e juros · abrir" : RECURRENCE_KIND_LABEL[c.kind]}</span>
              </span>
              <span className="truncate px-3 py-2 text-ink-secondary" title={c.payeeName}>{shortName(c.payeeName)}</span>
              <span className="truncate px-3 py-2 text-ink-secondary">{categoryName(c.categoryId)}</span>
              <span className="px-3 py-2 text-right tabular-nums text-navy-900">{eur(c.estimatedCents)}</span>
              <span className="px-3 py-2 text-center tabular-nums">{c.dayOfMonth}</span>
              <span className="px-3 py-2"><StatusBadge tone={CONTRACT_TONE[c.status]}>{RECURRENCE_STATUS_LABEL[c.status]}</StatusBadge></span>
              <span className="px-3 py-2 text-xs tabular-nums text-ink-secondary">{c.startDate ? dmy(c.startDate) : "—"} · {c.endDate ? dmy(c.endDate) : "sem fim"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Os salários do mês numa linha (fase 3): «Salários (4)», o total e o estado; abre os quatro. */
function SalaryGroup({ group, open, onToggle, children }: { group: Extract<MonthItem, { type: "salaries" }>; open: boolean; onToggle: () => void; children: ReactNode }) {
  const n = group.rows.length;
  const real = group.rows.every((r) => r.occurrence.realCents !== null) ? group.rows.reduce((s, r) => s + (r.occurrence.realCents ?? 0), 0) : null;
  const tone: StatusTone = group.overdue > 0 ? "danger" : group.paid === n ? "success" : "neutral";
  const label = group.overdue > 0 ? `${group.overdue} em atraso` : group.paid === n ? "Pagos" : `${group.paid} de ${n} pagos`;
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className={`${MONTH_ROW} w-full text-left text-sm hover:bg-surface-soft/60`}>
        <span className="py-2 text-center" title={dmy(group.dueDate)}>
          <span className="block text-base font-semibold leading-5 tabular-nums text-navy-900">{+group.dueDate.slice(8, 10)}</span>
          <span className="block text-[11px] leading-4 text-ink-muted">{weekdayShort(group.dueDate)}</span>
        </span>
        <span className="min-w-0 px-3 py-2">
          <span className="flex items-center gap-1.5 font-medium text-navy-900">
            <IconChevronDown size={14} className={`shrink-0 text-ink-muted transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
            Salários ({n})
          </span>
          <span className="block truncate text-xs text-ink-secondary">{group.rows.map((r) => r.payeeName.split(/\s+/)[0]).join(", ")}</span>
        </span>
        <span className="px-3 py-2 text-ink-secondary">Pessoal</span>
        <span className="px-3 py-2 text-right tabular-nums text-ink-secondary">{eur(group.rows.reduce((s, r) => s + r.occurrence.estimatedCents, 0))}</span>
        <span className="px-3 py-2 text-right font-semibold tabular-nums text-navy-900">{real === null ? "—" : eur(real)}</span>
        <span className="px-3 py-2"><StatusBadge tone={tone}>{label}</StatusBadge></span>
        <span className="px-3 py-2 text-right text-xs text-ink-secondary">{open ? "Fechar" : "Ver"}</span>
      </button>
      {open && <ul className="divide-y divide-line-subtle border-t border-line-subtle">{children}</ul>}
    </li>
  );
}

/**
 * Fase 3: avisos («aguarda fatura há 10 dias», «termina em 12 dias») e as sugestões de valor previsto
 * («tem vindo 15 % acima — passar para 690 €?»). Atualizar grava logo; «Agora não» esconde nesta sessão.
 */
function Insights({ month, onEdit }: { month: RecurrenceMonth; onEdit: (c: RecurrenceContract) => void }) {
  const mod = useFinanceV2Module();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alerts = month.alerts ?? [];
  const estimates = (month.estimates ?? []).filter((e) => !dismissed.has(e.contractId));
  if (alerts.length === 0 && estimates.length === 0) return null;
  const contractFor = (id: string) => month.rows.find((r) => r.contract?.id === id)?.contract ?? estimates.find((e) => e.contractId === id)?.contract ?? null;

  const apply = async (e: EstimateSuggestion) => {
    setSaving(e.contractId);
    setError(null);
    try {
      await mod.saveRecurrence.execute({ id: e.contractId, draft: { ...draftFromContract(e.contract), estimatedCents: e.suggestedCents } });
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Não foi possível atualizar o previsto.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className={`${GLASS_CARD} space-y-2 p-4`} aria-label="Avisos e sugestões">
      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      {alerts.map((a) => {
        const c = contractFor(a.contractId);
        return (
          <div key={a.kind === "awaiting_invoice" ? a.occurrenceId : `end-${a.contractId}`} className="flex flex-wrap items-center gap-3 text-sm">
            <span className={`h-2 w-2 shrink-0 rounded-full ${a.kind === "awaiting_invoice" ? "bg-amber-500" : "bg-brand-500"}`} aria-hidden />
            <span className="min-w-0 flex-1 text-ink">
              {a.kind === "awaiting_invoice" ? (
                a.paid ? (
                  <><span className="font-medium">{a.name}</span> está paga, mas falta a fatura (há {a.days} {a.days === 1 ? "dia" : "dias"}).</>
                ) : (
                  <><span className="font-medium">{a.name}</span> aguarda fatura há {a.days} {a.days === 1 ? "dia" : "dias"}.</>
                )
              ) : (
                <><span className="font-medium">{a.name}</span> termina {a.days === 0 ? "hoje" : `em ${a.days} ${a.days === 1 ? "dia" : "dias"}`} ({dmy(a.endDate)}) — renovar ou deixar acabar?</>
              )}
            </span>
            {a.kind === "ending" && c && <Button size="sm" variant="tertiary" onClick={() => onEdit(c)}>Abrir</Button>}
          </div>
        );
      })}
      {estimates.map((e) => (
        <div key={e.contractId} className="flex flex-wrap items-center gap-3 text-sm">
          <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500" aria-hidden />
          <span className="min-w-0 flex-1 text-ink">
            <span className="font-medium">{e.name}</span> tem vindo {Math.round(Math.abs(e.deviation) * 100)} % {e.deviation > 0 ? "acima" : "abaixo"} do previsto nos últimos {e.months.length} meses.
            Passar o previsto de <span className="tabular-nums">{eur(e.currentCents)}</span> para <span className="font-semibold tabular-nums">{eur(e.suggestedCents)}</span>?
          </span>
          <Button size="sm" variant="tertiary" onClick={() => setDismissed(new Set([...dismissed, e.contractId]))}>Agora não</Button>
          <Button size="sm" variant="secondary" loading={saving === e.contractId} onClick={() => void apply(e)}>Atualizar previsto</Button>
        </div>
      ))}
    </section>
  );
}
