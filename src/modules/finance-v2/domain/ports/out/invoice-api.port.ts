import type { Category, FinanceInvoice, Supplier } from "../../entities/invoice.ts";

export interface InvoiceApiPort {
  list(): Promise<FinanceInvoice[]>;
  get(id: string): Promise<FinanceInvoice | null>;
  /** Guarda o rascunho sem confirmar. */
  saveDraft(invoice: FinanceInvoice): Promise<FinanceInvoice>;
  /**
   * Confirma. Fornecedor novo (`supplier.id === null`) só é criado aqui e só se tudo passar; um NIF já
   * existente reutiliza esse fornecedor (regra do servidor, espelhada no protótipo).
   */
  confirm(invoice: FinanceInvoice): Promise<FinanceInvoice>;
  listCategories(): Promise<Category[]>;
  listSuppliers(): Promise<Supplier[]>;
  subscribe(listener: () => void): () => void;
}
