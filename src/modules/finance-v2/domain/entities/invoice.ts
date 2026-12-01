import type { ManualPayment } from "./payment-state.ts";

/**
 * Fatura (CONTEXT.md): documento fiscal de um fornecedor, sempre com o ficheiro original.
 * Modelo do protótipo — espelha o que a UI precisa; o contrato com o backend vem página a página.
 * Valores em cêntimos.
 */

export type InvoiceDocumentType = "invoice" | "credit_note";
export type ReviewStatus = "to_review" | "confirmed";
/** De onde vieram os dados: QR da AT e modelos do fornecedor são fidedignos; a IA é um palpite. */
export type ReadSource = "qr_at" | "layout" | "ai";

export type InvoiceField = "supplier" | "number" | "issueDate" | "dueDate" | "total" | "vat" | "category";

export interface SupplierRef {
  /** null = fornecedor novo (só é criado ao confirmar). */
  id: string | null;
  name: string;
  nif: string | null;
}

export interface InvoiceLine {
  id: string;
  description: string;
  quantity: number;
  unitCents: number;
  vatRate: number;
  totalCents: number;
  categoryId: string | null;
}

export interface FinanceInvoice {
  id: string;
  documentType: InvoiceDocumentType;
  reviewStatus: ReviewStatus;
  supplier: SupplierRef;
  number: string;
  /** YYYY-MM-DD */
  issueDate: string;
  dueDate: string | null;
  totalCents: number;
  vatCents: number;
  categoryId: string | null;
  /** A categoria veio do histórico deste fornecedor (não de um palpite). */
  categoryFromHistory: boolean;
  lines: InvoiceLine[];
  readSource: ReadSource;
  /** Campos em que a leitura teve dúvidas. */
  lowConfidenceFields: InvoiceField[];
  documentName: string;
  /** URL do ficheiro original (no protótipo, um object URL do ficheiro carregado, ou null). */
  documentUrl: string | null;
  /** Interruptor «Isto entra no stock» (null = sem decisão; só existe com o Stock ativo). */
  sendToStock: boolean | null;
  /** Outra fatura com o mesmo fornecedor, data e total mas outro número. */
  possibleDuplicateOf: string | null;
  bankMatchedCents: number;
  manualPayment: ManualPayment | null;
}

export interface Category {
  id: string;
  name: string;
  group: string;
  /** Sugestão de impacto em stock (o interruptor aparece ligado por omissão). */
  stockByDefault: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  nif: string | null;
}
