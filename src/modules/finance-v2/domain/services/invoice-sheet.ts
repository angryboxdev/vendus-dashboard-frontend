import type { FinanceInvoice } from "../entities/invoice.ts";
import { HISTORICAL_CUTOFF, derivePaymentState, outstandingCents, type PaymentMethod } from "../entities/payment-state.ts";

/** Regras da ficha da fatura (vista só de leitura de uma fatura confirmada). */

export interface VatRow {
  /** Taxa em % (null = desconhecida: fatura sem linhas). */
  rate: number | null;
  baseCents: number;
  vatCents: number;
}

/** Quadro de IVA por taxa, a partir das linhas (valores com IVA); sem linhas, uma só linha com o total. */
export function vatBreakdown(invoice: FinanceInvoice): VatRow[] {
  if (invoice.lines.length === 0) {
    return [{ rate: null, baseCents: invoice.totalCents - invoice.vatCents, vatCents: invoice.vatCents }];
  }
  const byRate = new Map<number, number>();
  for (const l of invoice.lines) byRate.set(l.vatRate, (byRate.get(l.vatRate) ?? 0) + l.totalCents);
  return [...byRate.entries()]
    .sort(([a], [b]) => b - a)
    .map(([rate, total]) => {
      const base = Math.round(total / (1 + rate / 100));
      return { rate, baseCents: base, vatCents: total - base };
    });
}

export function paymentStateOf(invoice: FinanceInvoice, today: string) {
  return derivePaymentState(
    { totalCents: invoice.totalCents, bankMatchedCents: invoice.bankMatchedCents, manualPayment: invoice.manualPayment, dueDate: invoice.dueDate, compensatedCents: invoice.documentType === "invoice" ? invoice.creditAppliedCents : 0, historicalBefore: HISTORICAL_CUTOFF },
    today,
  );
}

/** «Registar pagamento» só enquanto há valor em dívida (ADR-0047); nunca em rascunhos nem notas de crédito. */
export function canRegisterPayment(invoice: FinanceInvoice, today: string): boolean {
  return invoice.reviewStatus === "confirmed" && invoice.documentType === "invoice" && outstandingCents(paymentStateOf(invoice, today)) > 0;
}

export class PaymentNotAllowedError extends Error {
  constructor() {
    super("Esta fatura não tem valor em dívida — não é possível registar pagamento.");
    this.name = "PaymentNotAllowedError";
  }
}

export interface RegisterPaymentCommand {
  invoiceId: string;
  method: PaymentMethod;
  /** YYYY-MM-DD */
  date: string;
}

/** Faturas vizinhas na lista (para ← →): a ordem é a da lista que o utilizador estava a ver. */
export function neighbours(ids: readonly string[], currentId: string): { previousId: string | null; nextId: string | null; index: number; total: number } {
  const i = ids.indexOf(currentId);
  if (i < 0) return { previousId: null, nextId: null, index: 0, total: ids.length };
  return { previousId: ids[i - 1] ?? null, nextId: ids[i + 1] ?? null, index: i + 1, total: ids.length };
}
