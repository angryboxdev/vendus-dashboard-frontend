import { Download, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, FIELD, PageShell, SearchInput } from "../../../../components/ui/index.ts";
import type { BankPaymentSuggestion, PendingBankConfirmation } from "../../domain/ports/out/bank-suggestions.port.ts";
import {
  filterPayables,
  groupBySupplier,
  groupByUrgency,
  isAwaitingBank,
  isOpen,
  supplierBalance,
  supplierKeyOf,
  totalsOf,
  urgencyGroup,
  type PayableItem,
  type PayablesFilter,
  type Totals,
} from "../../domain/services/payables.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { CommitmentDialog } from "./CommitmentDialog.tsx";
import { DueLabel } from "./DueLabel.tsx";
import { dmy, eur } from "./format.ts";
import { GLASS_CARD } from "./glass.ts";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { ObligationDrawer } from "./ObligationDrawer.tsx";
import { PayDialog } from "./PayDialog.tsx";
import { payablesCsv, downloadText } from "./payables-export.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";
import { useFinanceData } from "./use-finance-data.ts";
import { usePayables } from "./use-payables.ts";
import { PaymentCalendarView } from "./calendar/PaymentCalendarView.tsx";

/** Colunas fixas, iguais em todos os grupos (alinhamento vertical): ☐ | A quem | Documento | Vencimento | Estado | Valor | Ação. */
const GRID = "grid grid-cols-1 sm:grid-cols-[40px_minmax(0,1.3fr)_minmax(0,1.2fr)_170px_190px_130px_110px] sm:items-stretch";
const CELL = "px-4 py-2.5";
const COL = "sm:border-l sm:border-line-subtle";

const KIND_LABEL: Record<PayableItem["kind"], string> = { invoice: "Fatura", occurrence: "Recorrência", commitment: "Compromisso", credit_note: "Nota de crédito" };

type View = "due" | "supplier";
type Display = "list" | "calendar";
type Tab = "open" | "bank";

/**
 * «A pagar» (grilling de 2026-12-04): tudo o que está em aberto, sem período; grupos por urgência ou
 * por fornecedor; previsto à parte; pagamento individual ou em lote; «A confirmar no banco».
 */
export function PayablesPage() {
  const view = usePayables();
  const { invoices, categories, suppliers } = useFinanceData();
  const navigate = useNavigate();
  const mod = useFinanceV2Module();
  const { paths } = mod;
  const [tab, setTab] = useState<Tab>("open");
  const [mode, setMode] = useState<View>("due");
  // Link direto: `?vista=calendario`.
  const [params] = useSearchParams();
  const [display, setDisplay] = useState<Display>(params.get("vista") === "calendario" ? "calendar" : "list");
  const [filter, setFilter] = useState<PayablesFilter>({ search: "", supplierKey: null, kind: "all", categoryId: null });
  const [selected, setSelected] = useState<string[]>([]);
  const [paying, setPaying] = useState<PayableItem[] | null>(null);
  const [newCommitment, setNewCommitment] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  // F4 (D3/D4): o que o extrato diz de cada fatura «a confirmar no banco» — decidido no servidor.
  const [confirmations, setConfirmations] = useState<Map<string, PendingBankConfirmation> | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (tab !== "bank") return;
    let alive = true;
    mod.getPendingBankConfirmations
      .execute()
      .then((list) => alive && setConfirmations(new Map(list.map((c) => [c.invoiceId, c]))))
      .catch(() => alive && setConfirmations(null));
    return () => {
      alive = false;
    };
  }, [tab, mod, view, reload]);
  const confirmPayment = async (invoiceId: string, s: BankPaymentSuggestion) => {
    setConfirmError(null);
    try {
      await mod.confirmBankSuggestion.execute(invoiceId, s);
      setReload((n) => n + 1);
    } catch (e) {
      setConfirmError(e instanceof Error ? e.message : String(e));
    }
  };

  const items = useMemo(() => (view ? filterPayables(view.items, filter) : []), [view, filter]);
  const supplierOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of view?.items ?? []) if (isOpen(i) || i.kind === "credit_note") m.set(supplierKeyOf(i), i.payeeName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt"));
  }, [view]);
  if (!view) return null;
  const today = view.today;

  const open = items.filter(isOpen);
  const awaiting = items.filter(isAwaitingBank);
  const kpi = (key: "overdue" | "this_week" | "next_30") => totalsOf(open.filter((i) => urgencyGroup(i.dueDate, today) === key));
  const previsto = totalsOf(open).estimatedCents;
  const selectedItems = open.filter((i) => selected.includes(i.key));
  const toggle = (key: string) => setSelected(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  const openRow = (i: PayableItem) => (i.kind === "invoice" || i.kind === "credit_note" ? navigate(paths.sheet(i.sourceId)) : setDrawer(i.sourceId));
  const drawerObligation = drawer ? view.obligations.find((o) => o.id === drawer) : undefined;

  const row = (i: PayableItem) => (
    <PayableRow key={i.key} item={i} today={today} selected={selected.includes(i.key)} onToggle={() => toggle(i.key)} onOpen={() => openRow(i)} onPay={() => setPaying([i])} invoices={invoices} />
  );

  return (
    <PageShell
      title="A pagar"
      description="Tudo o que a empresa deve, por ordem de urgência. Mostra sempre tudo o que está em aberto, sem período."
      actions={
        <>
          <Button variant="secondary" onClick={() => downloadText(`a-pagar-${today}.csv`, payablesCsv(tab === "open" ? [...open, ...items.filter((i) => i.kind === "credit_note")] : awaiting, today))}>
            <Download className="h-4 w-4" aria-hidden /> Exportar
          </Button>
          <Button variant="primary" onClick={() => setNewCommitment(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Novo compromisso
          </Button>
        </>
      }
    >
      {/* Totais (Q16) — quatro colunas iguais */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Totais">
        <Kpi label="Em atraso" value={kpi("overdue").confirmedCents} tone="danger" note={kpi("overdue").estimatedCents ? `+ ≈ ${eur(kpi("overdue").estimatedCents)} previsto` : undefined} />
        <Kpi label="Esta semana" value={kpi("this_week").confirmedCents} note={kpi("this_week").estimatedCents ? `+ ≈ ${eur(kpi("this_week").estimatedCents)} previsto` : undefined} />
        <Kpi label="Próximos 30 dias" value={kpi("next_30").confirmedCents} note={kpi("next_30").estimatedCents ? `+ ≈ ${eur(kpi("next_30").estimatedCents)} previsto` : undefined} />
        <Kpi label="Previsto" value={previsto} estimated note="Estimativas de recorrências" />
      </div>

      {/* Filtros (Q19) */}
      <div className={`${GLASS_CARD} flex flex-wrap items-center gap-2 p-3`}>
        <SearchInput label="Pesquisar" placeholder="Fornecedor, número, descrição" className="w-full sm:w-64" value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
        <select aria-label="Fornecedor" className={`${FIELD} w-full sm:w-56`} value={filter.supplierKey ?? ""} onChange={(e) => setFilter({ ...filter, supplierKey: e.target.value || null })}>
          <option value="">Todos os fornecedores</option>
          {supplierOptions.map(([k, name]) => (
            <option key={k} value={k}>{name}</option>
          ))}
        </select>
        <select aria-label="Tipo" className={`${FIELD} w-full sm:w-44`} value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value as PayablesFilter["kind"] })}>
          <option value="all">Todos os tipos</option>
          <option value="invoice">Faturas</option>
          <option value="occurrence">Recorrências</option>
          <option value="commitment">Compromissos</option>
        </select>
        <select aria-label="Categoria" className={`${FIELD} w-full sm:w-52`} value={filter.categoryId ?? ""} onChange={(e) => setFilter({ ...filter, categoryId: e.target.value || null })}>
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <GlassSegmented<Tab> label="Separador" size="sm" value={tab} onChange={setTab} items={[{ key: "open", label: "Em dívida" }, { key: "bank", label: `A confirmar no banco · ${awaiting.length}` }]} />
          {tab === "open" && <GlassSegmented<Display> label="Mostrar como" size="sm" value={display} onChange={setDisplay} items={[{ key: "list", label: "Lista" }, { key: "calendar", label: "Calendário" }]} />}
          {tab === "open" && display === "list" && <GlassSegmented<View> label="Agrupar" size="sm" value={mode} onChange={setMode} items={[{ key: "due", label: "Por vencimento" }, { key: "supplier", label: "Por fornecedor" }]} />}
        </div>
      </div>

      {/* Fornecedor filtrado: quanto lhe devo (Q10) */}
      {filter.supplierKey && tab === "open" && <SupplierBand items={items} name={supplierOptions.find(([k]) => k === filter.supplierKey)?.[1] ?? ""} />}

      {tab === "open" && display === "calendar" ? (
        <PaymentCalendarView items={items} today={today} onOpen={openRow} onPay={setPaying} />
      ) : tab === "bank" ? (
        <AwaitingBank items={awaiting} statementsCoverUntil={view.statementsCoverUntil} confirmations={confirmations} error={confirmError} onConfirm={confirmPayment} onOpen={openRow} />
      ) : open.length === 0 ? (
        <p className={`${GLASS_CARD} p-6 text-center text-sm text-ink-secondary`}>Nada em dívida{filter.supplierKey || filter.search ? " com estes filtros" : ""}.</p>
      ) : mode === "due" ? (
        <>
          {groupByUrgency(items, today).map((g) => (
            <GroupCard key={g.key} id={`grupo-${g.key}`} title={g.label} totals={g.totals} tone={g.key === "overdue" ? "danger" : undefined}>
              {g.rows.map(row)}
            </GroupCard>
          ))}
          {(() => {
            const credits = items.filter((i) => i.kind === "credit_note");
            return credits.length ? (
              <GroupCard title="Notas de crédito por aplicar" totals={null} creditCents={credits.reduce((s, c) => s + c.openCents, 0)}>
                {credits.map(row)}
              </GroupCard>
            ) : null;
          })()}
        </>
      ) : (
        groupBySupplier(items).map((g) => (
          <GroupCard key={g.key} title={g.payeeName} totals={null} balance={g.balance}>
            {g.rows.map(row)}
          </GroupCard>
        ))
      )}

      {/* Seleção para pagar em lote (Q7) */}
      {selectedItems.length > 0 && tab === "open" && display === "list" && (
        <div className="sticky bottom-4 z-10 flex justify-center">
          <div className="fv2-pill flex items-center gap-4 rounded-full px-5 py-2 shadow-pop">
            <span className="text-sm text-navy-900">
              {selectedItems.length} {selectedItems.length === 1 ? "selecionado" : "selecionados"} · <span className="font-semibold tabular-nums">{eur(selectedItems.reduce((s, i) => s + i.openCents, 0))}</span>
            </span>
            <Button size="sm" variant="tertiary" onClick={() => setSelected([])}>Limpar</Button>
            <Button size="sm" variant="primary" onClick={() => setPaying(selectedItems)}>Registar pagamento</Button>
          </div>
        </div>
      )}

      {paying && (
        <PayDialog
          lines={paying}
          allItems={view.items}
          today={today}
          onClose={() => {
            setPaying(null);
            setSelected([]);
          }}
        />
      )}
      {newCommitment && <CommitmentDialog suppliers={suppliers} categories={categories} onClose={() => setNewCommitment(false)} />}
      {drawerObligation && (
        <ObligationDrawer
          obligation={drawerObligation}
          item={view.items.find((i) => i.sourceId === drawerObligation.id)}
          invoices={invoices}
          onClose={() => setDrawer(null)}
          onPay={() => {
            const it = view.items.find((i) => i.sourceId === drawerObligation.id);
            setDrawer(null);
            if (it) setPaying([it]);
          }}
        />
      )}
    </PageShell>
  );
}

function Kpi({ label, value, tone, estimated, note }: { label: string; value: number; tone?: "danger"; estimated?: boolean; note?: string }) {
  return (
    <div className={`${GLASS_CARD} px-4 py-3`}>
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone === "danger" && value > 0 ? "text-red-700" : estimated ? "text-ink-secondary" : "text-navy-900"}`}>
        {estimated && value > 0 ? "≈ " : ""}
        {eur(value)}
      </p>
      <p className="h-4 text-xs text-ink-muted">{note ?? ""}</p>
    </div>
  );
}

function GroupCard({ id, title, totals, tone, balance, creditCents, children }: { id?: string; title: string; totals: Totals | null; tone?: "danger"; balance?: ReturnType<typeof supplierBalance>; creditCents?: number; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className={`${GLASS_CARD} overflow-hidden`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3 sm:px-5">
        <h2 className={`text-sm font-semibold ${tone === "danger" ? "text-red-700" : "text-navy-900"}`}>{title}</h2>
        <p className="flex flex-wrap items-center gap-4 text-sm tabular-nums">
          {totals && (totals.confirmedCents > 0 || totals.estimatedCents === 0) && <span className="font-semibold text-navy-900">{eur(totals.confirmedCents)}</span>}
          {totals && totals.estimatedCents > 0 && <span className="text-ink-muted">{totals.confirmedCents > 0 ? "+ " : ""}≈ {eur(totals.estimatedCents)} previsto</span>}
          {creditCents !== undefined && <span className="font-semibold fv2-credit">− {eur(creditCents)}</span>}
          {balance && <BalanceText balance={balance} />}
        </p>
      </header>
      <div role="table" aria-label={title}>
        <div role="row" className={`${GRID} hidden border-b border-line-subtle text-[11px] font-medium uppercase tracking-wide text-ink-muted sm:grid`}>
          <span role="columnheader" className={CELL}><span className="sr-only">Selecionar</span></span>
          <span role="columnheader" className={`${CELL} ${COL}`}>A quem</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Documento</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Vencimento</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Estado</span>
          <span role="columnheader" className={`${CELL} ${COL} text-right`}>Valor</span>
          <span role="columnheader" className={`${CELL} ${COL}`}><span className="sr-only">Ação</span></span>
        </div>
        {children}
      </div>
    </section>
  );
}

function BalanceText({ balance }: { balance: ReturnType<typeof supplierBalance> }) {
  return (
    <>
      {balance.owedCents >= 0 ? <span className="font-semibold text-navy-900">Devo {eur(balance.owedCents)}</span> : <span className="font-semibold fv2-credit">Crédito a seu favor {eur(-balance.owedCents)}</span>}
      {balance.creditCents > 0 && <span className="text-ink-muted">(− {eur(balance.creditCents)} em notas de crédito)</span>}
      {balance.estimatedCents > 0 && <span className="text-ink-muted">+ ≈ {eur(balance.estimatedCents)} previsto</span>}
    </>
  );
}

function PayableRow({ item: i, today, selected, onToggle, onOpen, onPay, invoices }: { item: PayableItem; today: string; selected: boolean; onToggle: () => void; onOpen: () => void; onPay: () => void; invoices: { id: string; number: string; totalCents: number }[] }) {
  const mod = useFinanceV2Module();
  const [due, setDue] = useState("");
  const credit = i.kind === "credit_note";
  const suggestions = i.suggestedInvoiceIds.map((id) => invoices.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <div role="row" className="border-b border-line-subtle last:border-b-0">
      <div className={`${GRID} transition-colors hover:bg-white/40`}>
        <span role="cell" className={`${CELL} flex items-center`}>
          {!credit && <input type="checkbox" aria-label={`Selecionar ${i.reference}`} checked={selected} onChange={onToggle} />}
        </span>
        <span role="cell" className={`${CELL} ${COL} flex min-w-0 flex-col justify-center`}>
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left text-sm font-medium text-navy-900 hover:underline">
            {i.payeeName}
          </button>
        </span>
        <span role="cell" className={`${CELL} ${COL} flex min-w-0 flex-col justify-center`}>
          <span className="block truncate text-sm text-navy-900">{i.reference}</span>
          <span className="block text-xs text-ink-muted">{KIND_LABEL[i.kind]}</span>
        </span>
        <span role="cell" className={`${CELL} ${COL} flex flex-col justify-center text-sm`}>
          {credit ? (
            <span className="text-ink-muted">—</span>
          ) : i.dueDate ? (
            <>
              <span className="block text-navy-900">{dmy(i.dueDate)}</span>
              <span className="block text-xs">
                <DueLabel dueDate={i.dueDate} today={today} />
              </span>
            </>
          ) : i.kind === "invoice" ? (
            <span className="flex flex-col items-start gap-1">
              <input type="date" aria-label={`Vencimento de ${i.reference}`} className={`${FIELD} h-8 w-full px-2 text-xs`} value={due} onChange={(e) => setDue(e.target.value)} />
              <button type="button" disabled={!due} onClick={() => void mod.setInvoiceDueDate.execute(i.sourceId, due)} className="text-xs font-medium text-orange-700 hover:underline disabled:text-ink-muted disabled:no-underline">
                Definir vencimento
              </button>
            </span>
          ) : (
            <span className="text-ink-muted">sem vencimento</span>
          )}
        </span>
        <span role="cell" className={`${CELL} ${COL} flex items-center`}>
          {credit ? <span className="text-sm fv2-credit">Por aplicar</span> : i.estimated ? <span className="text-sm text-ink-secondary">Previsto</span> : <PaymentStateBadge state={i.state} />}
        </span>
        <span role="cell" className={`${CELL} ${COL} flex items-center justify-end text-sm tabular-nums ${credit ? "fv2-credit" : i.estimated ? "text-ink-muted" : "font-semibold text-navy-900"}`}>
          {credit ? `− ${eur(i.openCents)}` : i.estimated ? `≈ ${eur(i.openCents)}` : eur(i.openCents)}
        </span>
        <span role="cell" className={`${CELL} ${COL} flex items-center justify-end`}>
          {!credit && (
            <Button size="sm" variant="secondary" onClick={onPay}>
              Pagar
            </Button>
          )}
        </span>
      </div>
      {suggestions.map((s) => (
        <div key={s.id} className="fv2-hint flex flex-wrap items-center gap-3 px-4 py-2 text-sm sm:pl-[56px]">
          <span>
            Possível fatura: <span className="font-medium">{s.number}</span> · <span className="tabular-nums">{eur(s.totalCents)}</span> — enquanto não decidir, conta a dobrar.
          </span>
          <span className="flex gap-1">
            <Button size="sm" variant="primary" onClick={() => void mod.linkInvoiceToObligation.execute(i.sourceId, s.id)}>Associar</Button>
            <Button size="sm" variant="tertiary" onClick={() => void mod.dismissSuggestion.execute(i.sourceId, s.id)}>Não é esta</Button>
          </span>
        </div>
      ))}
    </div>
  );
}

function BandCell({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="px-4 py-3 sm:border-l sm:border-line-subtle sm:first:border-l-0">
      <p className="text-xs text-ink-secondary">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular-nums ${tone ?? "text-navy-900"}`}>{value}</p>
    </div>
  );
}

function SupplierBand({ items, name }: { items: PayableItem[]; name: string }) {
  const b = supplierBalance(items);
  return (
    <section aria-label={`Saldo com ${name}`} className={`${GLASS_CARD} grid grid-cols-2 sm:grid-cols-4`}>
      <BandCell label="Faturas em aberto" value={eur(b.openCents)} />
      <BandCell label="− Notas de crédito por aplicar" value={b.creditCents ? `− ${eur(b.creditCents)}` : eur(0)} tone="fv2-credit" />
      {b.owedCents >= 0 ? <BandCell label={`= Devo a ${name}`} value={eur(b.owedCents)} /> : <BandCell label="Crédito a seu favor" value={eur(-b.owedCents)} tone="fv2-credit" />}
      <BandCell label="Previsto (recorrências)" value={b.estimatedCents ? `≈ ${eur(b.estimatedCents)}` : eur(0)} tone="text-ink-secondary" />
    </section>
  );
}

/**
 * Separador «A confirmar no banco» (Q1): pago à mão com a conta da empresa, à espera do movimento.
 * Faturas (F4): o servidor diz se há movimento (confirmar com 1 clique; só o valor coincide → abrir a
 * fatura), se o extrato já cobre a data sem ele, ou se ainda falta o extrato. Recorrências e faturas
 * sem resposta do servidor: a cobertura geral dos extratos, como antes.
 */
function AwaitingBank({
  items,
  statementsCoverUntil,
  confirmations,
  error,
  onConfirm,
  onOpen,
}: {
  items: PayableItem[];
  statementsCoverUntil: string | null;
  confirmations: Map<string, PendingBankConfirmation> | null;
  error: string | null;
  onConfirm: (invoiceId: string, s: BankPaymentSuggestion) => Promise<void>;
  onOpen: (i: PayableItem) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const grid = "grid grid-cols-1 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_130px_130px_minmax(0,1.4fr)] sm:items-stretch";
  if (items.length === 0) return <p className={`${GLASS_CARD} p-6 text-center text-sm text-ink-secondary`}>Nada à espera do banco.</p>;
  return (
    <section aria-label="A confirmar no banco" className={`${GLASS_CARD} overflow-hidden`}>
      {error && <p role="alert" className="border-b border-line-subtle bg-red-50 px-5 py-2 text-sm text-red-700">Não foi possível confirmar: {error}</p>}
      <div role="table" aria-label="A confirmar no banco">
        <div role="row" className={`${grid} hidden border-b border-line-subtle text-[11px] font-medium uppercase tracking-wide text-ink-muted sm:grid`}>
          <span role="columnheader" className={`${CELL} sm:pl-5`}>A quem</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Documento</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Pago em</span>
          <span role="columnheader" className={`${CELL} ${COL} text-right`}>Valor</span>
          <span role="columnheader" className={`${CELL} ${COL}`}>Banco</span>
        </div>
        {items.map((i) => {
          const paidOn = i.state.kind === "paid_pending_bank" ? i.state.paidOn : null;
          const missing = !!(paidOn && statementsCoverUntil && statementsCoverUntil >= paidOn);
          const server = i.kind === "invoice" ? confirmations?.get(i.sourceId) : undefined;
          const best = server?.suggestions[0];
          return (
            <div role="row" key={i.key} className={`${grid} border-b border-line-subtle last:border-b-0`}>
              <span role="cell" className={`${CELL} min-w-0 sm:pl-5`}>
                <button type="button" onClick={() => onOpen(i)} className="block max-w-full truncate text-left text-sm font-medium text-navy-900 hover:underline">{i.payeeName}</button>
              </span>
              <span role="cell" className={`${CELL} ${COL} min-w-0`}>
                <span className="block truncate text-sm text-navy-900">{i.reference}</span>
                {i.missingInvoice ? <span className="block text-xs text-amber-700">Falta a fatura</span> : <span className="block text-xs text-ink-muted">{KIND_LABEL[i.kind]}</span>}
              </span>
              <span role="cell" className={`${CELL} ${COL} text-sm text-navy-900`}>{dmy(paidOn)}</span>
              <span role="cell" className={`${CELL} ${COL} text-right text-sm font-semibold tabular-nums text-navy-900`}>{eur(i.totalCents)}</span>
              <span role="cell" className={`${CELL} ${COL} text-sm`}>
                {server ? (
                  server.state === "movement_found" && best ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 text-ink">
                        Movimento de {dmy(best.date)} · {eur(best.amountCents)}
                        {best.tier === 3 && <span className="block text-xs text-amber-700">Só o valor coincide: confira na fatura</span>}
                      </span>
                      {best.tier === 3 ? (
                        <Button size="sm" variant="secondary" onClick={() => onOpen(i)}>Abrir</Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busy === i.key}
                          disabled={busy !== null}
                          onClick={async () => {
                            setBusy(i.key);
                            try {
                              await onConfirm(i.sourceId, best);
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          Confirmar
                        </Button>
                      )}
                    </span>
                  ) : server.state === "no_movement_in_statement" ? (
                    <span className="text-red-700">O extrato já cobre este pagamento e não tem o movimento</span>
                  ) : (
                    <span className="text-ink-muted">À espera do extrato</span>
                  )
                ) : missing ? (
                  <span className="text-red-700">O extrato até {dmy(statementsCoverUntil)} chegou sem este movimento</span>
                ) : (
                  <span className="text-ink-muted">À espera do extrato</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
