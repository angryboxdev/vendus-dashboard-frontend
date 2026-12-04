import type { ManualPayment } from "./payment-state.ts";

/**
 * Obrigação sem fatura (grilling de «A pagar», 2026-12-04): uma OCORRÊNCIA de recorrência (renda,
 * eletricidade, salários, impostos) ou um COMPROMISSO PONTUAL lançado à mão (caução, multa,
 * adiantamento). Quando chega a fatura, associa-se a ela e passa a ser a fatura que conta.
 * Valores em cêntimos.
 */

export type ObligationOrigin =
  | { kind: "occurrence"; recurrenceName: string; /** YYYY-MM */ period: string; requiresInvoice: boolean }
  | { kind: "commitment"; documentName: string | null };

export interface Obligation {
  id: string;
  origin: ObligationOrigin;
  /** Fornecedor conhecido (null = só texto livre, ex.: «Autoridade Tributária»). */
  supplierId: string | null;
  payeeName: string;
  categoryId: string | null;
  /** YYYY-MM-DD */
  dueDate: string | null;
  amountCents: number;
  /** Valor estimado (ocorrência sem valor real): conta como «Previsto», nunca como confirmado. */
  estimated: boolean;
  /** Fatura associada: a partir daí a dívida é a da fatura. */
  invoiceId: string | null;
  bankMatchedCents: number;
  manualPayment: ManualPayment | null;
  cancelled: boolean;
  /** Faturas que talvez pertençam a esta obrigação (vários candidatos — o utilizador decide). */
  suggestedInvoiceIds: string[];
  /** YYYY-MM-DD de criação (ordem estável). */
  createdOn: string;
}

/** Rascunho de «Novo compromisso». */
export interface CommitmentDraft {
  supplierId: string | null;
  payeeName: string;
  amountCents: number;
  dueDate: string | null;
  categoryId: string | null;
  documentName: string | null;
}

export class PayablesValidationError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`Não foi possível: ${reasons.join("; ")}`);
    this.name = "PayablesValidationError";
    this.reasons = reasons;
  }
}
