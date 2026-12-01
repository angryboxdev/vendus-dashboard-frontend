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
}

export interface PaymentFacts {
  totalCents: number;
  /** Soma dos movimentos bancários associados a esta fatura. */
  bankMatchedCents: number;
  manualPayment: ManualPayment | null;
  /** YYYY-MM-DD ou null (sem vencimento). */
  dueDate: string | null;
}

export type PaymentState =
  | { kind: "to_pay"; remainingCents: number }
  | { kind: "overdue"; remainingCents: number; daysOverdue: number }
  | { kind: "partially_paid"; remainingCents: number }
  | { kind: "paid_pending_bank"; paidOn: string }
  | { kind: "paid_confirmed" }
  | { kind: "paid_off_bank"; paidOn: string };

export const PAYMENT_STATE_LABEL: Record<PaymentState["kind"], string> = {
  to_pay: "Por pagar",
  overdue: "Em atraso",
  partially_paid: "Paga parcialmente",
  paid_pending_bank: "Paga · a confirmar no banco",
  paid_confirmed: "Paga",
  paid_off_bank: "Paga fora do banco",
};

function daysBetween(fromYmd: string, toYmd: string): number {
  const a = Date.UTC(+fromYmd.slice(0, 4), +fromYmd.slice(5, 7) - 1, +fromYmd.slice(8, 10));
  const b = Date.UTC(+toYmd.slice(0, 4), +toYmd.slice(5, 7) - 1, +toYmd.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Ordem de precedência: o banco cobre tudo → Paga ✓; meio sem extrato → Paga fora do banco (final);
 * banco cobre parte → Paga parcialmente; pagamento registado com conta da empresa → a confirmar no
 * banco; senão Por pagar / Em atraso.
 */
export function derivePaymentState(facts: PaymentFacts, today: string): PaymentState {
  const total = Math.abs(facts.totalCents);
  const matched = Math.min(Math.abs(facts.bankMatchedCents), total);

  if (total > 0 && matched >= total) return { kind: "paid_confirmed" };
  if (facts.manualPayment?.method === "off_bank") return { kind: "paid_off_bank", paidOn: facts.manualPayment.date };
  if (matched > 0) return { kind: "partially_paid", remainingCents: total - matched };
  if (facts.manualPayment?.method === "company_account") return { kind: "paid_pending_bank", paidOn: facts.manualPayment.date };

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
