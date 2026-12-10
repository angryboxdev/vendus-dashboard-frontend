import type { ManualPayment } from "./payment-state.ts";

/**
 * Fatura (CONTEXT.md): documento fiscal de um fornecedor, sempre com o ficheiro original.
 * Modelo do protótipo — espelha o que a UI precisa; o contrato com o backend vem página a página.
 * Valores em cêntimos.
 */

export type InvoiceDocumentType = "invoice" | "credit_note";
export type ReviewStatus = "to_review" | "confirmed";
/** De onde vieram os dados: QR da AT e modelos do fornecedor são fidedignos; a IA é um palpite. */
/** `unknown`: dados reais — o backend ainda não guarda como foi lida. */
export type ReadSource = "qr_at" | "layout" | "ai" | "unknown";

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
  /**
   * Linha acrescentada pelo utilizador para acertar as linhas com o total (não veio do documento).
   * Exige descrição e categoria antes de confirmar (a categoria decide a dedutibilidade do IVA) e
   * fica fora do Stock. Fica registada no histórico.
   */
  addedToReconcile?: boolean;
  /**
   * O valor da linha foi escrito no ecrã (o preço passa a ser o total com IVA). Ao gravar, o preço sem
   * IVA sai do total. Sem esta marca, a linha segue com o preço lido do documento e o servidor recalcula-a
   * com os textos do documento (descontos, preços com mais casas) — nunca se adivinha pelo valor.
   */
  valueEdited?: boolean;
}

export interface FinanceInvoice {
  id: string;
  /** Número de lançamento (sequencial por empresa, pela ordem de entrada na app; atribuído pelo servidor). */
  entryNumber?: number | null;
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
  /**
   * Outra fatura do mesmo fornecedor com o MESMO número: a mesma fatura carregada duas vezes
   * (2026-12-06, Nº 204/207). Ausente = nenhuma.
   */
  duplicateOf?: string | null;
  /** Soma dos movimentos bancários associados (= soma de `bankMovements`). */
  bankMatchedCents: number;
  manualPayment: ManualPayment | null;
  /**
   * Notas de crédito: numa fatura, quanto foi compensado por notas de crédito; numa nota de crédito,
   * quanto dela já foi aplicado. Ausente = 0.
   */
  creditAppliedCents?: number;
  /** De onde veio o documento (fica para sempre — auditoria). */
  origin: InvoiceOrigin;
  /** Movimentos do extrato associados a esta fatura (a prova do pagamento, ADR-0047). */
  bankMovements: BankMovementRef[];
  /** Linha do tempo: recebida, lida, confirmada, paga… (mais antigo primeiro). */
  history: InvoiceEvent[];
  /**
   * Base e IVA por taxa tal como vêm no QR da AT (só quando lida por QR). É a verdade fiscal: o QR
   * não traz linhas, mas traz o valor por taxa — serve para dizer ONDE as linhas não batem.
   */
  qrVat: QrVatRow[] | null;
}

export interface QrVatRow {
  /** Taxa em % (0 = isenta). */
  rate: number;
  baseCents: number;
  vatCents: number;
}

export type OriginChannel = "upload" | "photo" | "email" | "manual";

export interface InvoiceOrigin {
  channel: OriginChannel;
  /** ISO 8601 */
  at: string;
  /** Quem carregou (null = chegou sozinha, por email). */
  by: string | null;
  /** Remetente, quando veio por email. */
  emailFrom: string | null;
}

export interface BankMovementRef {
  /** YYYY-MM-DD */
  date: string;
  account: string;
  description: string;
  amountCents: number;
}

export interface InvoiceEvent {
  /** ISO 8601 */
  at: string;
  label: string;
  by: string | null;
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
