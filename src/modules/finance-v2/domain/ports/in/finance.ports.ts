import type { PhotoCheck } from "../../services/photo-qr.ts";
import type { BatchExclusion } from "../../services/batch-confirm.ts";
import type { Holiday } from "../../entities/holiday.ts";
import type { RecurrenceContract, RecurrenceDraft, RecurrenceEmployee, RecurrenceOccurrence } from "../../entities/recurrence.ts";
import type { RecurrenceMonth } from "../../services/recurrence-month.ts";
import type { BankBalance } from "../../services/payment-calendar.ts";
import type { BankPaymentSuggestion, PendingBankConfirmation } from "../out/bank-suggestions.port.ts";
import type { Category, FinanceInvoice, Supplier } from "../../entities/invoice.ts";
import type { FileRejection, ReceivedDocument } from "../../entities/received-document.ts";
import type { IncomingFile } from "../out/document-intake.port.ts";
import type { FinanceSettings, FinanceSettingsPatch } from "../out/finance-settings.port.ts";
import type { CommitmentDraft, Obligation } from "../../entities/obligation.ts";
import type { PayableItem } from "../../services/payables.ts";
import type { BatchPaymentCommand, BatchPlan } from "../../services/batch-payment.ts";
import type { CategoryCatalog, CategoryGroupDraft, SubcategoryDraft } from "../../entities/category-catalog.ts";
import type { InvoiceDocument } from "../out/invoice-api.port.ts";
import type { RegisterPaymentCommand } from "../../services/invoice-sheet.ts";

export interface SubmitDocumentsResult {
  submitted: ReceivedDocument[];
  rejected: FileRejection[];
  /** Mais de 50 ficheiros: só os primeiros 50 foram enviados. */
  truncated: boolean;
}

export interface SubmitDocumentsPort {
  /** `photo`: tiradas/escolhidas como fotografia (a origem da fatura diz «fotografia»). */
  execute(files: IncomingFile[], channel?: "upload" | "photo"): Promise<SubmitDocumentsResult>;
}

export type CheckPhotoResult = { ok: true; file: IncomingFile; check: PhotoCheck } | { ok: false; message: string };

/** Preparar e verificar uma fotografia antes de a enviar (QR da AT lido no telemóvel). */
export interface CheckPhotoPort {
  execute(file: IncomingFile): Promise<CheckPhotoResult>;
}

export interface ListReceivedDocumentsPort {
  execute(): Promise<ReceivedDocument[]>;
}

export interface CancelReadingPort {
  execute(documentId: string): Promise<void>;
}

export interface RetryReadingPort {
  execute(documentId: string): Promise<void>;
}

export interface StartManualEntryPort {
  execute(documentId: string): Promise<string>;
}

export interface ListInvoicesPort {
  execute(): Promise<FinanceInvoice[]>;
}

/** F6: avisos da leitura (ex.: Bancos sem resposta) — a página mostra-os em vez de cair. */
export interface GetDataWarningsPort {
  execute(): Promise<string[]>;
}

export interface GetInvoicePort {
  execute(id: string): Promise<FinanceInvoice | null>;
}

export interface SaveInvoiceDraftPort {
  execute(invoice: FinanceInvoice): Promise<FinanceInvoice>;
}

export interface ConfirmInvoicePort {
  /** Recusa (InvoiceNotConfirmableError) se houver problemas que bloqueiam. `refresh: false` = sem reler tudo (lotes). */
  execute(invoice: FinanceInvoice, options?: { refresh?: boolean }): Promise<FinanceInvoice>;
}

export interface RegisterPaymentPort {
  /** Recusa (PaymentNotAllowedError) se a fatura já não tiver valor em dívida. */
  execute(command: RegisterPaymentCommand): Promise<FinanceInvoice>;
}

export interface OpenDocumentPort {
  execute(invoiceId: string): Promise<InvoiceDocument | null>;
}

export interface ListReferenceDataPort {
  execute(): Promise<{ categories: Category[]; suppliers: Supplier[] }>;
}

export interface GetFinanceSettingsPort {
  execute(): Promise<FinanceSettings>;
}

export interface UpdateFinanceSettingsPort {
  execute(patch: FinanceSettingsPatch): Promise<FinanceSettings>;
}

export interface GetCategoryCatalogPort {
  execute(): Promise<CategoryCatalog>;
}

export interface SaveCategoryGroupPort {
  /** Recusa (CatalogValidationError) com as razões; devolve o id. */
  execute(draft: CategoryGroupDraft): Promise<string>;
}

export interface SaveSubcategoryPort {
  /** Recusa (CatalogValidationError) com as razões; devolve o id. */
  execute(draft: SubcategoryDraft): Promise<string>;
}

export interface RemoveSubcategoryPort {
  /** Apaga se nenhuma fatura a usar; senão desativa. */
  execute(id: string): Promise<"deleted" | "deactivated">;
}

/** «A pagar» — o que a página precisa. */
export interface PayablesView {
  today: string;
  items: PayableItem[];
  obligations: Obligation[];
  statementsCoverUntil: string | null;
  /** Saldo das contas no último extrato (calendário: saldo previsto). */
  balance: BankBalance | null;
}

export interface ListPayablesPort {
  execute(): Promise<PayablesView>;
}

export interface RegisterBatchPaymentPort {
  /** Recusa (PayablesValidationError) com as razões. */
  execute(cmd: BatchPaymentCommand): Promise<BatchPlan>;
}

export interface CreateCommitmentPort {
  execute(draft: CommitmentDraft): Promise<string>;
}

export interface CancelObligationPort {
  execute(id: string): Promise<void>;
}

export interface LinkInvoiceToObligationPort {
  execute(obligationId: string, invoiceId: string): Promise<void>;
}

export interface DismissSuggestionPort {
  execute(obligationId: string, invoiceId: string): Promise<void>;
}

export interface SetInvoiceDueDatePort {
  execute(invoiceId: string, dueDate: string): Promise<void>;
}

export interface GetBankSuggestionsPort {
  /** «Possíveis pagamentos no banco» das faturas pedidas (mais de 30 dias em atraso ou a confirmar no banco). */
  execute(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>>;
}

/** F4: faturas «Paga · a confirmar no banco» e o estado do extrato de cada uma. */
export interface GetPendingBankConfirmationsPort {
  execute(): Promise<PendingBankConfirmation[]>;
}

export interface ConfirmBankSuggestionPort {
  /** Concilia o movimento com a fatura. Recusa (BankSuggestionNotAllowedError) fora das elegíveis. */
  execute(invoiceId: string, suggestion: BankPaymentSuggestion): Promise<void>;
}

/** Fase 4: o novo ecrã de Faturas está ligado para esta empresa? */
export interface GetScreenSwitchPort {
  execute(): Promise<boolean>;
  /** Como `execute`, mas diz se não foi possível saber (servidor sem resposta). */
  check(): Promise<{ enabled: boolean; unreachable: boolean }>;
}

/** Fase 4: ligar/desligar o novo ecrã (voltar atrás = desligar). */
export interface SetScreenSwitchPort {
  execute(enabled: boolean): Promise<boolean>;
}

export interface ReadWithAiPort {
  execute(documentId: string): Promise<void>;
}

export interface ReadInvoiceLinesPort {
  execute(invoiceId: string): Promise<FinanceInvoice>;
}

/** Recorrências no novo desenho (fase 1, 2026-12-06). */
export interface GetRecurrenceMonthPort {
  execute(period: string): Promise<RecurrenceMonth>;
}
export interface ListRecurrencesPort {
  execute(): Promise<RecurrenceContract[]>;
}
export interface LinkOccurrenceInvoicePort {
  execute(occurrenceId: string, invoiceId: string): Promise<void>;
}
/** Fase 2: gravar (criar/editar), com o documento opcional. Recusa com `RecurrenceValidationError`. */
export interface SaveRecurrencePort {
  execute(input: { id: string | null; draft: RecurrenceDraft; document?: File | null }): Promise<string>;
}
export interface ChangeRecurrenceStatusPort {
  execute(id: string, action: "pause" | "resume" | "close", closedAt?: string): Promise<void>;
}
/** Fase 3: histórico de pagamentos de uma recorrência (mais recentes primeiro). */
export interface GetRecurrenceHistoryPort {
  execute(id: string): Promise<RecurrenceOccurrence[]>;
}
export interface ListRecurrenceEmployeesPort {
  execute(): Promise<RecurrenceEmployee[]>;
}

/** Feriados da empresa para o calendário de pagamentos (2026-12-06). Nunca falha (lista vazia). */
export interface ListHolidaysPort {
  execute(from: string, to: string): Promise<Holiday[]>;
}

/** «Confirmar as prontas» (2026-12-06): preparar o lote (sugere categorias e revê) e confirmar. */
export interface BatchConfirmPort {
  prepare(pendingLines: ReadonlySet<string>): Promise<BatchPrepared>;
  execute(ids: readonly string[], pendingLines: ReadonlySet<string>, onProgress?: (done: number, total: number) => void): Promise<BatchConfirmResult>;
}
export interface BatchConfirmResult {
  confirmed: string[];
  /** Mudou entretanto e deixou de cumprir a regra — fica por rever. */
  skipped: string[];
  failed: Array<{ id: string; message: string }>;
}

/** Apagar uma fatura por rever (2026-12-06). Confirmadas não: mexem na DRE e nos pagamentos. */
export interface DeleteDraftInvoicePort {
  execute(invoiceId: string, options: { reason: string | null; confirmRemoveStockReview?: boolean }): Promise<void>;
}

export interface SuggestCategoriesPort {
  execute(invoiceId: string): Promise<Array<{ lineId: string; categoryId: string }>>;
}

/** Lote de «Rever todas»: as prontas e, das outras, quantas ficam de fora por cada motivo. */
export interface BatchPrepared {
  ready: FinanceInvoice[];
  heldBack: number;
  heldBackReasons: Array<{ reason: BatchExclusion; count: number }>;
}
