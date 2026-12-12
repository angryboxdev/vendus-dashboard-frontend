import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { Category, FinanceInvoice, Supplier } from "../../domain/entities/invoice.ts";
import { hasLinesToCategorize, reviewIssues, supplierWithSameNif } from "../../domain/services/review.ts";
import { batchExclusion, type BatchExclusion } from "../../domain/services/batch-confirm.ts";
import { canRegisterPayment, PaymentNotAllowedError, type RegisterPaymentCommand } from "../../domain/services/invoice-sheet.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import type {
  OpenDocumentPort,
  RegisterPaymentPort,
  ConfirmInvoicePort,
  GetInvoicePort,
  GetDataWarningsPort,
  ListInvoicesPort,
  ListReferenceDataPort,
  SaveInvoiceDraftPort,
  ReadInvoiceLinesPort,
  DeleteDraftInvoicePort,
  BatchConfirmPort,
  BatchPrepared,
  BatchConfirmResult,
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

export class GetDataWarningsUseCase implements GetDataWarningsPort {
  private readonly api: InvoiceApiPort;
  constructor(api: InvoiceApiPort) {
    this.api = api;
  }
  async execute(): Promise<string[]> {
    return (await this.api.warnings?.()) ?? [];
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

  async execute(invoice: FinanceInvoice, options?: { refresh?: boolean }): Promise<FinanceInvoice> {
    const blocking = reviewIssues(invoice).filter((i) => i.blocking).map((i) => i.message);
    if (blocking.length > 0) throw new InvoiceNotConfirmableError(blocking);
    // Um NIF = um fornecedor: um «fornecedor novo» com NIF já conhecido passa a ser o existente.
    let toConfirm = invoice;
    if (invoice.supplier.id === null) {
      const existing = supplierWithSameNif(invoice.supplier.nif, await this.api.listSuppliers());
      if (existing) toConfirm = { ...invoice, supplier: { id: existing.id, name: existing.name, nif: existing.nif } };
    }
    return this.api.confirm(toConfirm, options);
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

/** Confirmações em paralelo num lote (cada fatura é tratada sozinha no servidor; poucas para não o sobrecarregar). */
const BATCH_PARALLEL = 3;

/**
 * «Confirmar as prontas» (2026-12-06). `prepare` pede ao servidor as categorias das linhas vazias das
 * candidatas (como ao abrir a revisão) e devolve só as que cumprem `batchExclusion`; `execute` volta a
 * ler e a verificar CADA uma antes de a confirmar (pode ter mudado) e segue mesmo que uma falhe.
 */
export class BatchConfirmUseCase implements BatchConfirmPort {
  private readonly api: InvoiceApiPort;
  private readonly confirm: ConfirmInvoicePort;
  constructor(api: InvoiceApiPort, confirm: ConfirmInvoicePort) {
    this.api = api;
    this.confirm = confirm;
  }

  async prepare(pendingLines: ReadonlySet<string>): Promise<BatchPrepared> {
    const before = await this.api.list();
    const worthSuggesting = before.filter((i) => hasLinesToCategorize(i) && i.readSource === "qr_at" && i.supplier.id && !pendingLines.has(i.id));
    for (const inv of worthSuggesting) await this.api.suggestCategories(inv.id).catch(() => []);
    const all = await this.api.list();
    const toReview = all.filter((i) => i.reviewStatus === "to_review");
    const ready: FinanceInvoice[] = [];
    const reasons = new Map<BatchExclusion, number>();
    for (const i of toReview) {
      const why = batchExclusion(i, { pendingLines, all });
      if (why === null) ready.push(i);
      else reasons.set(why, (reasons.get(why) ?? 0) + 1);
    }
    const heldBackReasons = [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
    return { ready, heldBack: toReview.length - ready.length, heldBackReasons };
  }

  /**
   * Lê as faturas UMA vez, volta a verificar cada uma, confirma 3 de cada vez sem reler tudo a cada
   * fatura e relê uma vez no fim (antes: duas leituras completas por fatura — lento, 2026-12-06).
   */
  async execute(ids: readonly string[], pendingLines: ReadonlySet<string>, onProgress?: (done: number, total: number) => void): Promise<BatchConfirmResult> {
    const result: BatchConfirmResult = { confirmed: [], skipped: [], failed: [] };
    const all = await this.api.list();
    let done = 0;
    const one = async (id: string) => {
      const inv = all.find((i) => i.id === id);
      if (!inv || batchExclusion(inv, { pendingLines, all }) !== null) result.skipped.push(id);
      else {
        try {
          await this.confirm.execute(inv, { refresh: false });
          result.confirmed.push(id);
        } catch (e) {
          result.failed.push({ id, message: e instanceof InvoiceNotConfirmableError ? e.reasons.join(" · ") : e instanceof Error ? e.message : "Não foi possível confirmar." });
        }
      }
      onProgress?.(++done, ids.length);
    };
    try {
      const queue = [...ids];
      await Promise.all(Array.from({ length: Math.min(BATCH_PARALLEL, queue.length) }, async () => {
        for (let id = queue.shift(); id !== undefined; id = queue.shift()) await one(id);
      }));
    } finally {
      this.api.refresh();
    }
    // Pela ordem pedida (em paralelo chegam baralhadas).
    const order = (a: string, b: string) => ids.indexOf(a) - ids.indexOf(b);
    result.confirmed.sort(order);
    result.skipped.sort(order);
    result.failed.sort((a, b) => order(a.id, b.id));
    return result;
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
