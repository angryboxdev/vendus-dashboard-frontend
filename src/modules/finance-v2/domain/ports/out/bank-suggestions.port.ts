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

export interface BankSuggestionsPort {
  /** Sugestões por fatura (as faturas sem sugestões não aparecem). */
  suggest(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>>;
  /** Confirmar = conciliar o movimento com a fatura: fica a prova do pagamento e a fatura fica paga. */
  confirm(invoiceId: string, suggestion: BankPaymentSuggestion): Promise<void>;
}
