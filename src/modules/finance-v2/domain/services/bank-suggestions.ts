import type { FinanceInvoice } from "../entities/invoice.ts";
import { paymentStateOf } from "./invoice-sheet.ts";

/**
 * Na fatura, as sugestões do banco só aparecem nas faturas com MAIS de 30 dias de atraso (decisão do
 * utilizador, 2026-12-04: para não haver informação a mais) e nas «Paga · a confirmar no banco» (F4, D3:
 * o movimento que confirma o pagamento à mão). Na conciliação bancária aparecem sempre.
 */
export const BANK_SUGGESTIONS_MIN_DAYS_OVERDUE = 30;

export function showsBankSuggestions(invoice: FinanceInvoice, today: string): boolean {
  if (invoice.reviewStatus !== "confirmed" || invoice.documentType !== "invoice") return false;
  const state = paymentStateOf(invoice, today);
  if (state.kind === "paid_pending_bank") return true;
  return state.kind === "overdue" && state.daysOverdue > BANK_SUGGESTIONS_MIN_DAYS_OVERDUE;
}

/** A fatura está «Paga · a confirmar no banco» (as sugestões confirmam o pagamento em vez de o fazer). */
export function awaitsBankConfirmation(invoice: FinanceInvoice, today: string): boolean {
  return invoice.documentType === "invoice" && paymentStateOf(invoice, today).kind === "paid_pending_bank";
}

export const SUGGESTION_TIER_LABEL: Record<1 | 2 | 3, string> = {
  1: "Nome e valor coincidem",
  2: "Valor e data próxima",
  3: "Só o valor — confirme com cuidado",
};

export class BankSuggestionNotAllowedError extends Error {
  constructor() {
    super("Esta fatura já não está em atraso há mais de 30 dias nem à espera de confirmação no banco: concilie pela aba de conciliação bancária.");
    this.name = "BankSuggestionNotAllowedError";
  }
}
