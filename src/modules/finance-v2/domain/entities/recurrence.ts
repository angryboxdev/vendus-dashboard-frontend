/**
 * Recorrências no novo desenho (fase 1, 2026-12-06): o contrato (renda, energia, salários…) e cada
 * ocorrência mensal. Valores em cêntimos; datas AAAA-MM-DD; período AAAA-MM.
 */
export type RecurrenceKind = "fixed_contract" | "variable_invoice" | "recurring_service" | "payroll" | "bank_auto" | "fiscal";
export type RecurrenceStatus = "active" | "paused" | "closed";
export type OccurrenceStatus = "forecast" | "awaiting_invoice" | "invoice_linked" | "paid" | "cancelled";

export interface RecurrenceContract {
  id: string;
  name: string;
  supplierId: string | null;
  /** Fornecedor ou colaborador (salários). */
  payeeName: string;
  categoryId: string | null;
  kind: RecurrenceKind;
  estimatedCents: number;
  dayOfMonth: number;
  status: RecurrenceStatus;
  startDate: string;
  /** Fim previsto, encerrada ou pausada (o que houver). */
  endDate: string | null;
  requiresInvoice: boolean;
}

export interface RecurrenceOccurrence {
  id: string;
  recurrenceId: string;
  period: string;
  dueDate: string;
  estimatedCents: number;
  /** Valor real (da fatura associada); null = ainda previsto. */
  realCents: number | null;
  status: OccurrenceStatus;
  invoiceId: string | null;
  paidAt: string | null;
}

export const RECURRENCE_KIND_LABEL: Record<RecurrenceKind, string> = {
  fixed_contract: "Contrato fixo",
  variable_invoice: "Fatura variável",
  recurring_service: "Serviço",
  payroll: "Pessoal",
  bank_auto: "Débito automático",
  fiscal: "Fiscal",
};

export const OCCURRENCE_STATUS_LABEL: Record<OccurrenceStatus, string> = {
  forecast: "Previsto",
  awaiting_invoice: "Aguarda fatura",
  invoice_linked: "Fatura associada",
  paid: "Pago",
  cancelled: "Anulado",
};

export const RECURRENCE_STATUS_LABEL: Record<RecurrenceStatus, string> = { active: "Ativa", paused: "Pausada", closed: "Encerrada" };
