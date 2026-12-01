import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { Category, FinanceInvoice, Supplier } from "../../domain/entities/invoice.ts";
import { reviewIssues, supplierWithSameNif } from "../../domain/services/review.ts";
import type {
  ConfirmInvoicePort,
  GetInvoicePort,
  ListInvoicesPort,
  ListReferenceDataPort,
  SaveInvoiceDraftPort,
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
