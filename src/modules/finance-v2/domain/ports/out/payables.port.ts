import type { CommitmentDraft, Obligation } from "../../entities/obligation.ts";
import type { PaymentMethod } from "../../entities/payment-state.ts";
import type { BatchPlan } from "../../services/batch-payment.ts";
import type { BankBalance } from "../../services/payment-calendar.ts";

/** Obrigações sem fatura (ocorrências e compromissos) e a gravação dos pagamentos de «A pagar». */
export interface PayablesPort {
  listObligations(): Promise<Obligation[]>;
  /** Até que data há extratos importados (para o alerta «o extrato chegou sem o movimento»). */
  statementsCoverUntil(): Promise<string | null>;
  /** Saldo das contas à data do último extrato (soma das contas; null = sem extratos). Para o saldo previsto do calendário. */
  bankBalance(): Promise<BankBalance | null>;
  createCommitment(draft: CommitmentDraft): Promise<string>;
  cancelObligation(id: string): Promise<void>;
  /** Grava um plano já validado pelo domínio (faturas, obrigações e notas de crédito aplicadas). */
  applyBatchPayment(plan: BatchPlan, payment: { method: PaymentMethod; date: string; mode: "single" | "each" }): Promise<void>;
  /** Associa a fatura: a obrigação deixa de contar e o que já estava pago passa para a fatura. */
  linkInvoice(obligationId: string, invoiceId: string): Promise<void>;
  dismissSuggestion(obligationId: string, invoiceId: string): Promise<void>;
  setInvoiceDueDate(invoiceId: string, dueDate: string): Promise<void>;
}
