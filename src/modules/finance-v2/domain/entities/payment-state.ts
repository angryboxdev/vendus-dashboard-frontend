/**
 * Estado de pagamento (CONTEXT.md, ADR-0047): o ÚNICO estado de pagamento que o utilizador vê numa
 * fatura, sempre derivado. O extrato bancário é a prova do pagamento — associar o movimento é pagar.
 * Valores em cêntimos (positivos; uma nota de crédito usa o valor absoluto).
 */

export type PaymentMethod = "company_account" | "off_bank";

/** «Registar pagamento»: declaração manual, sempre com o meio. */
export interface ManualPayment {
  method: PaymentMethod;
  /** YYYY-MM-DD */
  date: string;
  /** Valor pago à mão (pagamento parcial). Ausente = pagou tudo o que faltava. */
  amountCents?: number;
  /** Lote pago numa só transferência (documento de pagamento, ADR-0041): espera-se um movimento com a soma. */
  transferId?: string;
}

export interface PaymentFacts {
  totalCents: number;
  /** Soma dos movimentos bancários associados a esta fatura. */
  bankMatchedCents: number;
  manualPayment: ManualPayment | null;
  /** YYYY-MM-DD ou null (sem vencimento). */
  dueDate: string | null;
  /** Notas de crédito aplicadas a esta fatura (compensação, sem dinheiro a sair). */
  compensatedCents?: number;
  /** YYYY-MM-DD: data de corte do histórico (`HISTORICAL_CUTOFF`). */
  historicalBefore?: string;
}

/**
 * Data de corte do histórico (decisão de 2026-12-04, igual ao backend): um pagamento à mão pela conta
 * da empresa ANTES desta data, sem movimento que o prove, fica «Paga (histórico)» — final.
 */
export const HISTORICAL_CUTOFF = "2026-12-01";

export type PaymentState =
  | { kind: "to_pay"; remainingCents: number }
  | { kind: "overdue"; remainingCents: number; daysOverdue: number }
  | { kind: "partially_paid"; remainingCents: number }
  | { kind: "paid_pending_bank"; paidOn: string }
  | { kind: "paid_confirmed" }
  | { kind: "paid_off_bank"; paidOn: string }
  | { kind: "paid_compensated" }
  | { kind: "paid_historical"; paidOn: string };

export const PAYMENT_STATE_LABEL: Record<PaymentState["kind"], string> = {
  to_pay: "Por pagar",
  overdue: "Em atraso",
  partially_paid: "Paga parcialmente",
  paid_pending_bank: "Paga · a confirmar no banco",
  paid_confirmed: "Paga",
  paid_off_bank: "Paga fora do banco",
  paid_compensated: "Paga por compensação",
  paid_historical: "Paga (histórico)",
};

function daysBetween(fromYmd: string, toYmd: string): number {
  const a = Date.UTC(+fromYmd.slice(0, 4), +fromYmd.slice(5, 7) - 1, +fromYmd.slice(8, 10));
  const b = Date.UTC(+toYmd.slice(0, 4), +toYmd.slice(5, 7) - 1, +toYmd.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Ordem de precedência (ADR-0047 + adenda de 2026-12-04):
 * 1. notas de crédito cobrem tudo → Paga por compensação (final, sem banco);
 * 2. banco (+ compensação) cobre tudo → Paga ✓;
 * 3. pagamento registado à mão que fecha o que falta → fora do banco (final) ou a confirmar no banco;
 * 4. pago só em parte (banco, compensação ou valor parcial à mão) → Paga parcialmente, falta o resto;
 * 5. senão Por pagar / Em atraso.
 */
export function derivePaymentState(facts: PaymentFacts, today: string): PaymentState {
  const total = Math.abs(facts.totalCents);
  const matched = Math.min(Math.abs(facts.bankMatchedCents), total);
  const compensated = Math.min(Math.abs(facts.compensatedCents ?? 0), total);

  if (total > 0 && compensated >= total) return { kind: "paid_compensated" };
  const covered = Math.min(matched + compensated, total);
  if (total > 0 && covered >= total) return { kind: "paid_confirmed" };

  const manual = facts.manualPayment;
  if (manual) {
    const paidByHand = Math.min(manual.amountCents ?? total - covered, total - covered);
    if (covered + paidByHand >= total) {
      if (manual.method === "off_bank") return { kind: "paid_off_bank", paidOn: manual.date };
      if (facts.historicalBefore && manual.date < facts.historicalBefore) return { kind: "paid_historical", paidOn: manual.date };
      return { kind: "paid_pending_bank", paidOn: manual.date };
    }
    return { kind: "partially_paid", remainingCents: total - covered - paidByHand };
  }
  if (covered > 0) return { kind: "partially_paid", remainingCents: total - covered };

  if (facts.dueDate && facts.dueDate < today) {
    return { kind: "overdue", remainingCents: total, daysOverdue: daysBetween(facts.dueDate, today) };
  }
  return { kind: "to_pay", remainingCents: total };
}

/** Ainda conta em «A pagar» (e por quanto). */
export function outstandingCents(state: PaymentState): number {
  switch (state.kind) {
    case "to_pay":
    case "overdue":
    case "partially_paid":
      return state.remainingCents;
    default:
      return 0;
  }
}
