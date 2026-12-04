import type { Category, FinanceInvoice, Supplier } from "../../entities/invoice.ts";
import type { FileRejection, ReceivedDocument } from "../../entities/received-document.ts";
import type { IncomingFile } from "../out/document-intake.port.ts";
import type { FinanceSettings, FinanceSettingsPatch } from "../out/finance-settings.port.ts";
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
  execute(files: IncomingFile[]): Promise<SubmitDocumentsResult>;
}

export interface ListReceivedDocumentsPort {
  execute(): Promise<ReceivedDocument[]>;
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

export interface GetInvoicePort {
  execute(id: string): Promise<FinanceInvoice | null>;
}

export interface SaveInvoiceDraftPort {
  execute(invoice: FinanceInvoice): Promise<FinanceInvoice>;
}

export interface ConfirmInvoicePort {
  /** Recusa (InvoiceNotConfirmableError) se houver problemas que bloqueiam. */
  execute(invoice: FinanceInvoice): Promise<FinanceInvoice>;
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
