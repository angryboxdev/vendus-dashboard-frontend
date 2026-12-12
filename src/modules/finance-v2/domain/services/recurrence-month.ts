import type { FinanceInvoice } from "../entities/invoice.ts";
import type { RecurrenceContract, RecurrenceOccurrence } from "../entities/recurrence.ts";
import type { EstimateSuggestion, RecurrenceAlert } from "./recurrence-insights.ts";

/**
 * «Este mês» das Recorrências (fase 1, 2026-12-06): cada pagamento recorrente do mês como uma tarefa —
 * previsto → aguarda fatura → fatura associada → pago — com o progresso do mês e, quando chegou uma fatura
 * do mesmo fornecedor, a sugestão «associar» (antes era preciso escrever o ID da fatura). Funções puras.
 */
export interface RecurrenceMonthRow {
  occurrence: RecurrenceOccurrence;
  contract: RecurrenceContract | null;
  /** Nome a mostrar (fornecedor ou colaborador; senão o nome da recorrência). */
  payeeName: string;
  /** Valor que conta: o real quando há, senão o previsto. */
  amountCents: number;
  /** Venceu e não está paga nem anulada. */
  overdue: boolean;
  /** Fatura que muito provavelmente é desta ocorrência (associa-se com um clique). */
  suggestion: FinanceInvoice | null;
  /**
   * Todas as faturas do fornecedor que ainda podem ser desta ocorrência, de qualquer mês (rendas pagas fora do
   * prazo: o pagamento de dezembro é a fatura de outubro). Escolhe-se à mão; mais antigas primeiro.
   */
  candidates: FinanceInvoice[];
}

export interface RecurrenceMonth {
  period: string;
  rows: RecurrenceMonthRow[];
  progress: { paid: number; total: number; paidCents: number; totalCents: number };
  /** Fase 3: avisos e sugestões de valor previsto (preenchidos pelo caso de uso). */
  alerts?: RecurrenceAlert[];
  estimates?: EstimateSuggestion[];
}

const DAY = 86_400_000;
const toUtc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
/** Até quantos dias antes/depois do vencimento uma fatura ainda pode ser deste mês. */
const SUGGESTION_WINDOW_DAYS = 40;
/** Diferença máxima face ao previsto para sugerir (energia/água variam, mas não ao dobro). */
const SUGGESTION_MAX_DEVIATION = 0.5;

/**
 * A fatura do fornecedor da recorrência que encaixa nesta ocorrência: confirmada, fatura (não nota de
 * crédito), ainda não associada a outra ocorrência, com data perto do vencimento e valor perto do
 * previsto. Com várias, fica a de valor mais próximo — só se for claramente a melhor (senão, nenhuma:
 * o utilizador decide na página anterior).
 */
export function suggestInvoice(occ: RecurrenceOccurrence, contract: RecurrenceContract | null, invoices: readonly FinanceInvoice[], linked: ReadonlySet<string>): FinanceInvoice | null {
  if (!contract?.supplierId || occ.invoiceId || occ.status === "paid" || occ.status === "cancelled") return null;
  const target = occ.estimatedCents;
  const candidates = invoices.filter(
    (i) =>
      i.reviewStatus === "confirmed" &&
      i.documentType === "invoice" &&
      i.supplier.id === contract.supplierId &&
      !linked.has(i.id) &&
      Math.abs(toUtc(i.issueDate) - toUtc(occ.dueDate)) <= SUGGESTION_WINDOW_DAYS * DAY &&
      (target <= 0 || Math.abs(i.totalCents - target) <= target * SUGGESTION_MAX_DEVIATION),
  );
  if (candidates.length <= 1) return candidates[0] ?? null;
  const ranked = [...candidates].sort((a, b) => Math.abs(a.totalCents - target) - Math.abs(b.totalCents - target));
  const [best, second] = ranked;
  return Math.abs(best!.totalCents - target) < Math.abs(second!.totalCents - target) ? best! : null;
}

/** Faturas do fornecedor da recorrência ainda livres (confirmadas, não notas de crédito, sem ocorrência), de qualquer data. */
export function invoiceCandidates(occ: RecurrenceOccurrence, contract: RecurrenceContract | null, invoices: readonly FinanceInvoice[], linked: ReadonlySet<string>): FinanceInvoice[] {
  if (!contract?.supplierId || occ.invoiceId || (occ.status !== "forecast" && occ.status !== "awaiting_invoice" && !occ.missingInvoice)) return [];
  return invoices
    .filter((i) => i.reviewStatus === "confirmed" && i.documentType === "invoice" && i.supplier.id === contract.supplierId && !linked.has(i.id))
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.number.localeCompare(b.number));
}

export function buildRecurrenceMonth(
  period: string,
  contracts: readonly RecurrenceContract[],
  occurrences: readonly RecurrenceOccurrence[],
  invoices: readonly FinanceInvoice[],
  linkedInvoiceIds: readonly string[],
  today: string,
): RecurrenceMonth {
  const byId = new Map(contracts.map((c) => [c.id, c]));
  const linked = new Set(linkedInvoiceIds);
  const taken = new Set<string>();
  const rows = occurrences
    .filter((o) => o.period === period)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (byId.get(a.recurrenceId)?.name ?? "").localeCompare(byId.get(b.recurrenceId)?.name ?? ""))
    .map((o): RecurrenceMonthRow => {
      const contract = byId.get(o.recurrenceId) ?? null;
      // A mesma fatura nunca é sugerida a duas ocorrências.
      const suggestion = suggestInvoice(o, contract, invoices, new Set([...linked, ...taken]));
      if (suggestion) taken.add(suggestion.id);
      return {
        occurrence: o,
        contract,
        payeeName: contract?.payeeName || contract?.name || "Recorrência",
        amountCents: o.realCents ?? o.estimatedCents,
        overdue: o.dueDate < today && o.status !== "paid" && o.status !== "cancelled",
        suggestion,
        candidates: invoiceCandidates(o, contract, invoices, linked),
      };
    });
  const counted = rows.filter((r) => r.occurrence.status !== "cancelled");
  const paid = counted.filter((r) => r.occurrence.status === "paid");
  return {
    period,
    rows,
    progress: {
      paid: paid.length,
      total: counted.length,
      paidCents: paid.reduce((s, r) => s + r.amountCents, 0),
      totalCents: counted.reduce((s, r) => s + r.amountCents, 0),
    },
  };
}

/** Mês seguinte/anterior (AAAA-MM). */
export function shiftMonth(period: string, step: number): string {
  const d = new Date(Date.UTC(+period.slice(0, 4), +period.slice(5, 7) - 1 + step, 1));
  return d.toISOString().slice(0, 7);
}
