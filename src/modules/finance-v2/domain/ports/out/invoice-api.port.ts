import type { Category, FinanceInvoice, Supplier } from "../../entities/invoice.ts";
import type { RegisterPaymentCommand } from "../../services/invoice-sheet.ts";

export interface InvoiceDocument {
  url: string;
  kind: "pdf" | "image";
  fileName: string;
}

export interface CategorySuggestion {
  lineId: string;
  categoryId: string;
}

export interface ConfirmOptions {
  /**
   * `false` = não voltar a ler tudo depois de confirmar (o lote confirma várias e lê uma vez no fim —
   * antes eram duas leituras completas por fatura, 2026-12-06). Devolve a fatura dada, confirmada.
   */
  refresh?: boolean;
}

export interface DeleteDraftOptions {
  reason: string | null;
  confirmRemoveStockReview?: boolean;
}

export interface InvoiceApiPort {
  list(): Promise<FinanceInvoice[]>;
  /** F6: partes de outras áreas que não carregaram na última leitura (mensagens exatas). Sem isto: nenhuma. */
  warnings?(): Promise<string[]>;
  get(id: string): Promise<FinanceInvoice | null>;
  /** Guarda o rascunho sem confirmar. */
  saveDraft(invoice: FinanceInvoice): Promise<FinanceInvoice>;
  /**
   * Confirma. Fornecedor novo (`supplier.id === null`) só é criado aqui e só se tudo passar; um NIF já
   * existente reutiliza esse fornecedor (regra do servidor, espelhada no protótipo).
   */
  confirm(invoice: FinanceInvoice, options?: ConfirmOptions): Promise<FinanceInvoice>;
  /** Volta a ler as faturas e avisa a UI (depois de um lote confirmado com `refresh: false`). */
  refresh(): void;
  /** Regista o pagamento manual (meio + data). O servidor recusa se não houver valor em dívida. */
  registerPayment(command: RegisterPaymentCommand): Promise<FinanceInvoice>;
  /** «Ler linhas»: a IA lê as linhas de uma fatura lida só pelo QR (rascunho). Devolve a fatura com as linhas. */
  readLines(invoiceId: string): Promise<FinanceInvoice>;
  /**
   * Sugere a categoria das linhas SEM categoria de um rascunho (o servidor grava-as; nunca muda as
   * escolhidas). Devolve só as linhas sugeridas.
   */
  suggestCategories(invoiceId: string): Promise<CategorySuggestion[]>;
  /**
   * Apaga uma fatura por rever (ex.: a mesma carregada duas vezes): a fatura, as linhas e o ficheiro;
   * o servidor regista o motivo no histórico. `StockReviewRemovalRequiredError` se já houver compra
   * por rever no Stock e `confirmRemoveStockReview` não vier.
   */
  deleteDraft(invoiceId: string, options: DeleteDraftOptions): Promise<void>;
  /** O ficheiro original para mostrar (PDF ou imagem); null se não houver. */
  openDocument(invoiceId: string): Promise<InvoiceDocument | null>;
  listCategories(): Promise<Category[]>;
  listSuppliers(): Promise<Supplier[]>;
  subscribe(listener: () => void): () => void;
}
