import type { FinanceInvoice } from "../entities/invoice.ts";
import { paymentStateOf } from "./invoice-sheet.ts";

/**
 * Na fatura, as sugestões do banco só aparecem nas faturas com MAIS de 30 dias de atraso (decisão do
 * utilizador, 2026-12-04: para não haver informação a mais). Na conciliação bancária aparecem sempre.
 */
export const BANK_SUGGESTIONS_MIN_DAYS_OVERDUE = 30;

export function showsBankSuggestions(invoice: FinanceInvoice, today: string): boolean {
  if (invoice.reviewStatus !== "confirmed" || invoice.documentType !== "invoice") return false;
  const state = paymentStateOf(invoice, today);
  return state.kind === "overdue" && state.daysOverdue > BANK_SUGGESTIONS_MIN_DAYS_OVERDUE;
}

export const SUGGESTION_TIER_LABEL: Record<1 | 2 | 3, string> = {
  1: "Nome e valor coincidem",
  2: "Valor e data próxima",
  3: "Só o valor — confirme com cuidado",
};

export class BankSuggestionNotAllowedError extends Error {
  constructor() {
    super("Esta fatura já não está em atraso há mais de 30 dias: concilie pela aba de conciliação bancária.");
    this.name = "BankSuggestionNotAllowedError";
  }
}
