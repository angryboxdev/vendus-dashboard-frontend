import type { CommitmentDraft, Obligation } from "../entities/obligation.ts";
import type { FinanceInvoice } from "../entities/invoice.ts";
import { HISTORICAL_CUTOFF, derivePaymentState, outstandingCents, type PaymentState } from "../entities/payment-state.ts";
import { paymentStateOf } from "./invoice-sheet.ts";

/**
 * «A pagar» (grilling de 2026-12-04, Q1–Q21). Funções puras sobre faturas + obrigações.
 * Datas YYYY-MM-DD; valores em cêntimos (positivos; notas de crédito como crédito).
 */

export type PayableKind = "invoice" | "occurrence" | "commitment" | "credit_note";

export interface PayableItem {
  /** `${kind}:${sourceId}` */
  key: string;
  kind: PayableKind;
  sourceId: string;
  supplierId: string | null;
  payeeName: string;
  /** Número do documento, ou «Renda · dez. 2026», ou «Compromisso». */
  reference: string;
  categoryId: string | null;
  dueDate: string | null;
  /** Em dívida (ou crédito por aplicar, numa nota de crédito). */
  openCents: number;
  /** Valor do documento/obrigação (para o que já foi pago, ex.: «a confirmar no banco»). */
  totalCents: number;
  /** Estimativa (ocorrência sem valor real) — conta como Previsto. */
  estimated: boolean;
  state: PaymentState;
  /** Ocorrência paga mas cuja recorrência exige fatura que ainda não chegou. */
  missingInvoice: boolean;
  suggestedInvoiceIds: string[];
}

function obligationState(o: Obligation, today: string): PaymentState {
  return derivePaymentState({ totalCents: o.amountCents, bankMatchedCents: o.bankMatchedCents, manualPayment: o.manualPayment, dueDate: o.dueDate, historicalBefore: HISTORICAL_CUTOFF }, today);
}

const MONTHS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
export function obligationReference(o: Obligation): string {
  if (o.origin.kind === "commitment") return "Compromisso";
  const [y, m] = o.origin.period.split("-");
  return `${o.origin.recurrenceName} · ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Todas as linhas (em dívida, a confirmar no banco e créditos por aplicar). */
export function buildPayables(invoices: readonly FinanceInvoice[], obligations: readonly Obligation[], today: string): PayableItem[] {
  const out: PayableItem[] = [];
  for (const inv of invoices) {
    if (inv.reviewStatus !== "confirmed") continue;
    if (inv.documentType === "credit_note") {
      // Crédito por aplicar = total − reembolsado pelo banco − já aplicado a faturas.
      const open = Math.abs(inv.totalCents) - Math.abs(inv.bankMatchedCents) - (inv.creditAppliedCents ?? 0);
      if (open > 0)
        out.push({ key: `credit_note:${inv.id}`, kind: "credit_note", sourceId: inv.id, supplierId: inv.supplier.id, payeeName: inv.supplier.name, reference: inv.number, categoryId: inv.categoryId, dueDate: null, openCents: open, totalCents: Math.abs(inv.totalCents), estimated: false, state: { kind: "to_pay", remainingCents: open }, missingInvoice: false, suggestedInvoiceIds: [] });
      continue;
    }
    const state = paymentStateOf(inv, today);
    out.push({ key: `invoice:${inv.id}`, kind: "invoice", sourceId: inv.id, supplierId: inv.supplier.id, payeeName: inv.supplier.name, reference: inv.number, categoryId: inv.categoryId, dueDate: inv.dueDate, openCents: outstandingCents(state), totalCents: Math.abs(inv.totalCents), estimated: false, state, missingInvoice: false, suggestedInvoiceIds: [] });
  }
  for (const o of obligations) {
    // Com fatura associada, é a fatura que conta (nunca a dobrar).
    if (o.cancelled || o.invoiceId) continue;
    const state = obligationState(o, today);
    const paid = outstandingCents(state) === 0;
    out.push({
      key: `${o.origin.kind}:${o.id}`,
      kind: o.origin.kind,
      sourceId: o.id,
      supplierId: o.supplierId,
      payeeName: o.payeeName,
      reference: obligationReference(o),
      categoryId: o.categoryId,
      dueDate: o.dueDate,
      openCents: outstandingCents(state),
      totalCents: o.amountCents,
      estimated: o.estimated,
      state,
      missingInvoice: paid && o.origin.kind === "occurrence" && o.origin.requiresInvoice,
      suggestedInvoiceIds: o.suggestedInvoiceIds,
    });
  }
  return out;
}

/** O que ainda se deve (lista principal). */
export const isOpen = (i: PayableItem) => i.kind !== "credit_note" && i.openCents > 0;
/** Pago à mão com a conta da empresa, à espera do movimento (separador próprio, Q1). */
export const isAwaitingBank = (i: PayableItem) => i.state.kind === "paid_pending_bank";

export type UrgencyGroupKey = "overdue" | "no_due" | "this_week" | "next_30" | "later";
export const URGENCY_GROUPS: Array<{ key: UrgencyGroupKey; label: string }> = [
  { key: "overdue", label: "Em atraso" },
  { key: "no_due", label: "Sem vencimento" },
  { key: "this_week", label: "Esta semana" },
  { key: "next_30", label: "Próximos 30 dias" },
  { key: "later", label: "Mais tarde" },
];

function daysFrom(today: string, ymd: string): number {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((d(ymd) - d(today)) / 86_400_000);
}

export function urgencyGroup(dueDate: string | null, today: string): UrgencyGroupKey {
  if (!dueDate) return "no_due";
  const days = daysFrom(today, dueDate);
  if (days < 0) return "overdue";
  if (days <= 7) return "this_week";
  if (days <= 30) return "next_30";
  return "later";
}

export interface Totals {
  confirmedCents: number;
  estimatedCents: number;
}
export function totalsOf(items: readonly PayableItem[]): Totals {
  const t = { confirmedCents: 0, estimatedCents: 0 };
  for (const i of items) {
    if (i.kind === "credit_note") continue;
    if (i.estimated) t.estimatedCents += i.openCents;
    else t.confirmedCents += i.openCents;
  }
  return t;
}

const byDue = (a: PayableItem, b: PayableItem) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || a.payeeName.localeCompare(b.payeeName, "pt");

/** Grupos por urgência (Q3), só os que têm linhas, com os totais (Q5). */
export function groupByUrgency(items: readonly PayableItem[], today: string) {
  return URGENCY_GROUPS.map((g) => {
    const rows = items.filter((i) => isOpen(i) && urgencyGroup(i.dueDate, today) === g.key).sort(byDue);
    return { ...g, rows, totals: totalsOf(rows) };
  }).filter((g) => g.rows.length > 0);
}

export interface SupplierBalance {
  /** Faturas e compromissos em aberto (confirmado). */
  openCents: number;
  /** Notas de crédito por aplicar. */
  creditCents: number;
  /** open − credit (negativo = crédito a seu favor). */
  owedCents: number;
  /** Ocorrências estimadas. */
  estimatedCents: number;
}

/** «Devo ao fornecedor» (Q10): faturas/compromissos em aberto − notas de crédito por aplicar; previsto à parte. */
export function supplierBalance(items: readonly PayableItem[]): SupplierBalance {
  let open = 0;
  let credit = 0;
  let estimated = 0;
  for (const i of items) {
    if (i.kind === "credit_note") credit += i.openCents;
    else if (!isOpen(i)) continue;
    else if (i.estimated) estimated += i.openCents;
    else open += i.openCents;
  }
  return { openCents: open, creditCents: credit, owedCents: open - credit, estimatedCents: estimated };
}

/** Vista «Por fornecedor»: um bloco por quem se paga, com o saldo (créditos incluídos). */
export function groupBySupplier(items: readonly PayableItem[]) {
  const map = new Map<string, PayableItem[]>();
  for (const i of items) {
    if (!isOpen(i) && i.kind !== "credit_note") continue;
    const k = i.supplierId ?? `name:${i.payeeName}`;
    map.set(k, [...(map.get(k) ?? []), i]);
  }
  return [...map.entries()]
    .map(([key, rows]) => ({ key, payeeName: rows[0].payeeName, rows: [...rows].sort(byDue), balance: supplierBalance(rows) }))
    .filter((g) => g.rows.some(isOpen))
    .sort((a, b) => b.balance.owedCents - a.balance.owedCents);
}

export interface PayablesFilter {
  search: string;
  supplierKey: string | null;
  kind: "all" | "invoice" | "occurrence" | "commitment";
  categoryId: string | null;
}

export function supplierKeyOf(i: Pick<PayableItem, "supplierId" | "payeeName">): string {
  return i.supplierId ?? `name:${i.payeeName}`;
}

/** Filtros (Q19). As notas de crédito seguem o fornecedor (para o saldo), não o tipo. */
export function filterPayables(items: readonly PayableItem[], f: PayablesFilter): PayableItem[] {
  const q = f.search.trim().toLocaleLowerCase("pt-PT");
  return items.filter((i) => {
    if (f.supplierKey && supplierKeyOf(i) !== f.supplierKey) return false;
    if (f.kind !== "all" && i.kind !== f.kind && !(i.kind === "credit_note" && f.supplierKey)) return false;
    if (f.categoryId && i.categoryId !== f.categoryId && i.kind !== "credit_note") return false;
    if (q && !`${i.payeeName} ${i.reference}`.toLocaleLowerCase("pt-PT").includes(q)) return false;
    return true;
  });
}

/** Problemas que impedem criar um compromisso pontual (Q14). */
export function commitmentProblems(d: CommitmentDraft): string[] {
  const out: string[] = [];
  if (!d.supplierId && !d.payeeName.trim()) out.push("Diga a quem se paga.");
  if (!(Number.isInteger(d.amountCents) && d.amountCents > 0)) out.push("O valor tem de ser maior que zero.");
  if (!d.dueDate) out.push("Falta o vencimento.");
  if (!d.categoryId) out.push("Escolha a categoria.");
  return out;
}
