import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { Category, FinanceInvoice, Supplier } from "../../domain/entities/invoice.ts";
import { reviewIssues, supplierWithSameNif } from "../../domain/services/review.ts";
import { canRegisterPayment, PaymentNotAllowedError, type RegisterPaymentCommand } from "../../domain/services/invoice-sheet.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import type {
  OpenDocumentPort,
  RegisterPaymentPort,
  ConfirmInvoicePort,
  GetInvoicePort,
  ListInvoicesPort,
  ListReferenceDataPort,
  SaveInvoiceDraftPort,
  ReadInvoiceLinesPort,
  DeleteDraftInvoicePort,
} from "../../domain/ports/in/finance.ports.ts";
import type { InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";

export class ListInvoicesUseCase implements ListInvoicesPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  execute(): Promise<FinanceInvoice[]> {
    return this.api.list();
  }
}

export class GetInvoiceUseCase implements GetInvoicePort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  execute(id: string): Promise<FinanceInvoice | null> {
    return this.api.get(id);
  }
}

export class SaveInvoiceDraftUseCase implements SaveInvoiceDraftPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  execute(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    return this.api.saveDraft(invoice);
  }
}

export class ConfirmInvoiceUseCase implements ConfirmInvoicePort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }

  async execute(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    const blocking = reviewIssues(invoice).filter((i) => i.blocking).map((i) => i.message);
    if (blocking.length > 0) throw new InvoiceNotConfirmableError(blocking);
    // Um NIF = um fornecedor: um «fornecedor novo» com NIF já conhecido passa a ser o existente.
    let toConfirm = invoice;
    if (invoice.supplier.id === null) {
      const existing = supplierWithSameNif(invoice.supplier.nif, await this.api.listSuppliers());
      if (existing) toConfirm = { ...invoice, supplier: { id: existing.id, name: existing.name, nif: existing.nif } };
    }
    return this.api.confirm(toConfirm);
  }
}

export class ListReferenceDataUseCase implements ListReferenceDataPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  async execute(): Promise<{ categories: Category[]; suppliers: Supplier[] }> {
    const [categories, suppliers] = await Promise.all([this.api.listCategories(), this.api.listSuppliers()]);
    return { categories, suppliers };
  }
}

export class RegisterPaymentUseCase implements RegisterPaymentPort {
  private readonly api: InvoiceApiPort;
  private readonly today: () => string;
  constructor(api: InvoiceApiPort, today: () => string) {
    this.api = api;
    this.today = today;
  }

  async execute(command: RegisterPaymentCommand): Promise<FinanceInvoice> {
    const invoice = await this.api.get(command.invoiceId);
    if (!invoice || !canRegisterPayment(invoice, this.today())) throw new PaymentNotAllowedError();
    return this.api.registerPayment(command);
  }
}

export class OpenDocumentUseCase implements OpenDocumentPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  execute(invoiceId: string): Promise<InvoiceDocument | null> {
    return this.api.openDocument(invoiceId);
  }
}

/** Sugerir categorias às linhas sem categoria de uma fatura por rever (2026-12-06). Nunca falha a revisão. */
export class SuggestCategoriesUseCase {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  async execute(invoiceId: string): Promise<Array<{ lineId: string; categoryId: string }>> {
    return this.api.suggestCategories(invoiceId).catch(() => []);
  }
}

/** Apagar uma fatura por rever (2026-12-06): só rascunhos; uma confirmada não se apaga aqui. */
export class DeleteDraftInvoiceUseCase implements DeleteDraftInvoicePort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  async execute(invoiceId: string, options: { reason: string | null; confirmRemoveStockReview?: boolean }): Promise<void> {
    const inv = await this.api.get(invoiceId);
    if (!inv) return; // já não existe: nada a fazer
    if (inv.reviewStatus !== "to_review") throw new Error("Só se apagam faturas por rever. Uma fatura confirmada já conta na DRE e nos pagamentos.");
    const reason = options.reason?.trim() || null;
    await this.api.deleteDraft(invoiceId, { reason, ...(options.confirmRemoveStockReview ? { confirmRemoveStockReview: true } : {}) });
  }
}

/** «Ler linhas» (decisão A, 2026-12-05): só numa fatura por rever. */
export class ReadInvoiceLinesUseCase implements ReadInvoiceLinesPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  async execute(invoiceId: string): Promise<FinanceInvoice> {
    const inv = await this.api.get(invoiceId);
    if (!inv || inv.reviewStatus !== "to_review") throw new Error("Só se leem linhas numa fatura por rever.");
    return this.api.readLines(invoiceId);
  }
}
