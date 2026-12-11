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
  /** Fim previsto, encerrada ou pausada (o que houver) — para mostrar. */
  endDate: string | null;
  requiresInvoice: boolean;
  /** Para editar (fase 2): o fim previsto tal como foi escrito, e o resto do formulário. */
  plannedEndDate?: string | null;
  employeeId?: string | null;
  paymentMethod?: RecurrencePaymentMethod;
  paymentPeriodOffset?: 0 | -1;
  vat?: RecurrenceVat;
  notes?: string | null;
}

export type RecurrencePaymentMethod = "transfer" | "direct_debit" | "check" | "cash" | "card" | "mbway" | "other";
export const RECURRENCE_PAYMENT_LABEL: Record<RecurrencePaymentMethod, string> = {
  transfer: "Transferência",
  direct_debit: "Débito direto",
  card: "Cartão",
  mbway: "MB WAY",
  cash: "Numerário",
  check: "Cheque",
  other: "Outro",
};

/** IVA do valor previsto: sem IVA, já incluído, ou a acrescer (com a taxa). */
export type RecurrenceVat = { mode: "exempt" } | { mode: "included" | "excluded"; rate: number };

/** O formulário de uma recorrência (criar ou editar). Valores em cêntimos. */
export interface RecurrenceDraft {
  name: string;
  supplierId: string | null;
  /** Nome do fornecedor (ou do colaborador, nos salários). */
  payeeName: string;
  employeeId: string | null;
  kind: RecurrenceKind;
  categoryId: string | null;
  estimatedCents: number;
  dayOfMonth: number;
  startDate: string;
  endDate: string | null;
  paymentMethod: RecurrencePaymentMethod;
  requiresInvoice: boolean;
  /** 0 = o pagamento refere-se ao próprio mês; -1 = ao anterior (salários). */
  paymentPeriodOffset: 0 | -1;
  vat: RecurrenceVat;
  notes: string;
}

/** Colaborador para as recorrências de salários. */
export interface RecurrenceEmployee {
  id: string;
  name: string;
  active: boolean;
}

export class RecurrenceValidationError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join(" "));
    this.name = "RecurrenceValidationError";
    this.problems = problems;
  }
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
  /** Paga sem a fatura que o contrato exige (ex.: débito direto antes de a fatura chegar). */
  missingInvoice?: boolean;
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
