/**
 * «Possíveis pagamentos no banco» (B8, pedido de 2026-12-04): movimentos de saída do extrato, ainda
 * sem documento, que podem ser o pagamento de uma fatura. A mesma pontuação da conciliação bancária
 * (backend `invoice-payment-suggestions.service.ts`). Nunca concilia sozinho.
 */
export interface BankPaymentSuggestion {
  movementId: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  amountCents: number;
  /** 1 = nome + valor; 2 = valor e data próxima; 3 = só o valor (fraco). */
  tier: 1 | 2 | 3;
  confidence: number;
}

/**
 * Fatura «Paga · a confirmar no banco» e o que o extrato diz dela (F4 do Financeiro interligado,
 * backend `GET /api/bank-statements/invoices/pending-bank-confirmations`):
 * - `movement_found` — há movimento compatível: confirmar com 1 clique (nunca sozinho);
 * - `no_movement_in_statement` — o extrato já cobre a data do pagamento (e os 5 dias seguintes) sem o movimento;
 * - `waiting_statement` — o extrato ainda não cobre esses dias.
 */
export type BankConfirmationState = "movement_found" | "no_movement_in_statement" | "waiting_statement";

export interface PendingBankConfirmation {
  invoiceId: string;
  supplierId: string | null;
  supplierName: string;
  invoiceNumber: string;
  /** YYYY-MM-DD */
  paidAt: string;
  openCents: number;
  state: BankConfirmationState;
  suggestions: BankPaymentSuggestion[];
}

export interface BankSuggestionsPort {
  /** Sugestões por fatura (as faturas sem sugestões não aparecem). */
  suggest(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>>;
  /** Confirmar = conciliar o movimento com a fatura: fica a prova do pagamento e a fatura fica paga. */
  confirm(invoiceId: string, suggestion: BankPaymentSuggestion): Promise<void>;
  /** Faturas pagas à mão pela conta da empresa que esperam pelo extrato (D3/D4). */
  pendingConfirmations(): Promise<PendingBankConfirmation[]>;
}
