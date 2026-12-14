import type { Category, FinanceInvoice, Supplier } from "../../domain/entities/invoice.ts";
import { MAX_READ_ATTEMPTS, type FileRejection, type ReceivedDocument } from "../../domain/entities/received-document.ts";
import { canAutoConfirm, normalizeNif } from "../../domain/services/review.ts";
import type { DocumentIntakePort, IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import type { CategorySuggestion, DeleteDraftOptions, InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";
import { linkDuplicates } from "../../domain/services/duplicates.ts";
import type { FinanceSettings, FinanceSettingsPort } from "../../domain/ports/out/finance-settings.port.ts";
import type { CategoryCatalogPort } from "../../domain/ports/out/category-catalog.port.ts";
import type { CategoryCatalog, CategoryGroup, Subcategory } from "../../domain/entities/category-catalog.ts";
import { invoiceCategories } from "../../domain/services/category-rules.ts";
import type { CommitmentDraft, Obligation } from "../../domain/entities/obligation.ts";
import type { ManualPayment, PaymentMethod } from "../../domain/entities/payment-state.ts";
import type { PayablesPort } from "../../domain/ports/out/payables.port.ts";
import type { BatchPlan } from "../../domain/services/batch-payment.ts";
import { DEMO_ACCOUNT, DEMO_USER, FAKE_STATEMENTS_COVER_UNTIL, FAKE_SUPPLIERS, fakeCatalog, fakeFreeMovements, fakeObligations, SUPPLIER_HISTORY, buildHistory, qrVatFor, seedInvoices } from "./fake-data.ts";
import type { BankPaymentSuggestion, BankSuggestionsPort, PendingBankConfirmation } from "../../domain/ports/out/bank-suggestions.port.ts";
import { outstandingCents } from "../../domain/entities/payment-state.ts";
import { paymentStateOf } from "../../domain/services/invoice-sheet.ts";
import { simulatedInvoicePdf } from "./simulated-invoice-pdf.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import type { RegisterPaymentCommand } from "../../domain/services/invoice-sheet.ts";

/**
 * «Servidor» em memória do protótipo: a fila de leitura (2 em simultâneo, até 3 tentativas
 * automáticas), as faturas, os fornecedores e as configurações. Imita as regras do backend:
 * um NIF = um fornecedor, fornecedor novo só criado ao confirmar, confirmação automática (Q12c).
 *
 * Nomes de ficheiro de teste: «erro» → falha a leitura; «recibo» → não é fatura; «dup» → já existia.
 */

export interface FakeTiming {
  /** Tempo na fila antes de começar a ler. */
  queueMs: number;
  /** Tempo de cada tentativa de leitura. */
  readMs: number;
  schedule: (fn: () => void, ms: number) => void;
}

const DEFAULT_TIMING: FakeTiming = { queueMs: 500, readMs: 1800, schedule: (fn, ms) => void setTimeout(fn, ms) };
const CONCURRENCY = 2;

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export class InMemoryFinanceStore {
  invoices: FinanceInvoice[] = seedInvoices();
  suppliers: Supplier[] = [...FAKE_SUPPLIERS];
  /** Catálogo de categorias (Configurações › Categorias); a fatura vê só as subcategorias ativas. */
  catalog: Omit<CategoryCatalog, "usage"> = fakeCatalog();
  get categories(): Category[] {
    return invoiceCategories({ ...this.catalog, usage: {} });
  }
  documents: ReceivedDocument[] = [];
  /** «A pagar»: ocorrências e compromissos pontuais. */
  obligations: Obligation[] = fakeObligations();
  statementsCoverUntil: string | null = FAKE_STATEMENTS_COVER_UNTIL;
  /** Saldo das contas no último extrato (FICTÍCIO): chega para dezembro até aos salários. */
  bankBalance: { balanceCents: number; asOf: string } | null = FAKE_STATEMENTS_COVER_UNTIL ? { balanceCents: 1_600_000, asOf: FAKE_STATEMENTS_COVER_UNTIL } : null;
  /** Movimentos de saída do extrato ainda sem documento (para as sugestões do banco). */
  freeMovements = fakeFreeMovements();
  settings: FinanceSettings = {
    sendInvoicesToStock: true,
    autoConfirmWithQr: false,
    stockModuleActive: true,
    inboundEmailAddress: "faturas.exemplo@entrada.exemplo.pt",
    vatPeriodicity: "quarterly",
    branch: "restauracao",
    packages: { deliveryPlatforms: true, salesReconciliation: true, stock: true },
  };

  private readonly files = new Map<string, IncomingFile>();
  private readonly listeners = new Set<() => void>();
  private readonly timing: FakeTiming;
  private reading = 0;
  private seq = 0;
  /** Cria object URLs para pré-visualizar o ficheiro carregado (injetável para testes). */
  private readonly toUrl: (file: IncomingFile) => string | null;

  constructor(timing: Partial<FakeTiming> = {}, toUrl?: (file: IncomingFile) => string | null) {
    this.timing = { ...DEFAULT_TIMING, ...timing };
    this.toUrl = toUrl ?? (() => null);
  }

  /** Número de lançamento seguinte (como o trigger do servidor). */
  nextEntryNumber(): number {
    return Math.max(0, ...this.invoices.map((i) => i.entryNumber ?? 0)) + 1;
  }

  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${Date.now().toString(36)}-${this.seq}`;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(): void {
    for (const l of this.listeners) l();
  }

  // ── Fila de leitura ──

  enqueue(files: IncomingFile[], channel: ReceivedDocument["channel"]): ReceivedDocument[] {
    const now = new Date().toISOString();
    const docs = files.map((f) => {
      const doc: ReceivedDocument = { id: this.nextId("doc"), fileName: f.name, channel, status: "received", attempts: 0, invoiceId: null, errorMessage: null, autoConfirmed: false, receivedAt: now };
      this.files.set(doc.id, f);
      return doc;
    });
    this.documents = [...docs, ...this.documents];
    this.emit();
    this.timing.schedule(() => this.pump(), this.timing.queueMs);
    return docs;
  }

  /** «Cancelar»: sai da fila; uma leitura em curso acaba sem efeito (finishAttempt já não o encontra). */
  cancel(id: string): void {
    this.documents = this.documents.filter((d) => d.id !== id);
    this.emit();
  }

  retry(id: string): void {
    this.patchDoc(id, { status: "received", attempts: 0, errorMessage: null });
    this.timing.schedule(() => this.pump(), this.timing.queueMs);
  }

  /** Demonstração: um PDF que «chega por email» enquanto o utilizador está na app. */
  simulateEmailArrival(fileName: string): void {
    this.enqueue([{ name: fileName, type: "application/pdf", size: 1, handle: null }], "email");
  }

  startManualEntry(id: string): string {
    const doc = this.documents.find((d) => d.id === id);
    const file = this.files.get(id);
    const invoice: FinanceInvoice = {
      id: this.nextId("inv"), entryNumber: this.nextEntryNumber(), documentType: "invoice", reviewStatus: "to_review",
      supplier: { id: null, name: "", nif: null }, number: "", issueDate: new Date().toISOString().slice(0, 10), dueDate: null,
      totalCents: 0, vatCents: 0, categoryId: null, categoryFromHistory: false, lines: [], readSource: "ai", lowConfidenceFields: [],
      documentName: doc?.fileName ?? "documento.pdf", documentUrl: file ? this.toUrl(file) : null,
      sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
      origin: { channel: "manual", at: new Date().toISOString(), by: DEMO_USER, emailFrom: null }, bankMovements: [],
      history: [{ at: new Date().toISOString(), label: "Lançada à mão (o documento não foi lido)", by: DEMO_USER }],
      qrVat: null,
    };
    this.invoices = [invoice, ...this.invoices];
    this.patchDoc(id, { status: "ready", invoiceId: invoice.id, errorMessage: null });
    return invoice.id;
  }

  private patchDoc(id: string, patch: Partial<ReceivedDocument>): void {
    this.documents = this.documents.map((d) => (d.id === id ? { ...d, ...patch } : d));
    this.emit();
  }

  private pump(): void {
    while (this.reading < CONCURRENCY) {
      const next = [...this.documents].reverse().find((d) => d.status === "received");
      if (!next) return;
      this.reading += 1;
      this.patchDoc(next.id, { status: "reading", attempts: next.attempts + 1 });
      this.timing.schedule(() => this.finishAttempt(next.id), this.timing.readMs);
    }
  }

  private finishAttempt(id: string): void {
    this.reading -= 1;
    const doc = this.documents.find((d) => d.id === id);
    if (doc) this.readDocument(doc);
    this.pump();
  }

  private readDocument(doc: ReceivedDocument): void {
    const name = doc.fileName.toLowerCase();
    if (name.includes("erro")) {
      if (doc.attempts < MAX_READ_ATTEMPTS) {
        this.patchDoc(doc.id, { status: "received" });
        this.timing.schedule(() => this.pump(), this.timing.queueMs);
      } else {
        this.patchDoc(doc.id, { status: "read_error", errorMessage: "Não foi possível ler o documento (ficheiro danificado ou ilegível)." });
      }
      return;
    }
    if (name.includes("recibo")) {
      this.patchDoc(doc.id, { status: "not_invoice", errorMessage: "Parece um recibo ou comprovativo, não uma fatura." });
      return;
    }
    if (name.includes("dup")) {
      const existing = this.invoices.find((i) => i.reviewStatus === "confirmed");
      this.patchDoc(doc.id, { status: "duplicate", invoiceId: existing?.id ?? null });
      return;
    }
    const draft = this.extract(doc);
    const autoConfirm = canAutoConfirm(draft, this.settings.autoConfirmWithQr);
    const invoice: FinanceInvoice = autoConfirm ? { ...draft, reviewStatus: "confirmed" } : draft;
    this.invoices = [invoice, ...this.invoices];
    this.patchDoc(doc.id, { status: "ready", invoiceId: invoice.id, autoConfirmed: autoConfirm });
  }

  /** Leitura simulada: o resultado depende do nome do ficheiro (determinístico). */
  private extract(doc: ReceivedDocument): FinanceInvoice {
    const h = hash(doc.fileName);
    const file = this.files.get(doc.id);
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const total = 5_000 + (h % 90_000);
    const vat = Math.round(total - total / 1.23);
    const origin = { channel: doc.channel === "email" ? ("email" as const) : file?.type.startsWith("image/") ? ("photo" as const) : ("upload" as const), at: doc.receivedAt, by: doc.channel === "email" ? null : DEMO_USER, emailFrom: doc.channel === "email" ? "faturacao@fornecedor.exemplo" : null };
    const base = {
      origin,
      bankMovements: [],
      history: buildHistory({ origin, readSource: "qr_at", reviewStatus: "to_review", issueDate: today, manualPayment: null, bankMovements: [] }),
      id: this.nextId("inv"),
      entryNumber: this.nextEntryNumber(),
      documentType: "invoice" as const,
      reviewStatus: "to_review" as const,
      number: `FT ${2026}/${1000 + (h % 9000)}`,
      issueDate: today,
      dueDate: due,
      totalCents: total,
      vatCents: vat,
      lines: [],
      documentName: doc.fileName,
      documentUrl: file ? this.toUrl(file) : null,
      possibleDuplicateOf: null,
      bankMatchedCents: 0,
      manualPayment: null,
    };
    const kind = h % 20;
    if (kind < 12) {
      // Fornecedor conhecido, QR da AT, categoria do histórico.
      const s = this.suppliers[h % this.suppliers.length]!;
      const categoryId = SUPPLIER_HISTORY[s.id] ?? null;
      const stock = this.categories.find((c) => c.id === categoryId)?.stockByDefault ?? false;
      return { ...base, supplier: { ...s }, categoryId, categoryFromHistory: categoryId !== null, readSource: "qr_at", lowConfidenceFields: [], sendToStock: stock ? true : null, qrVat: qrVatFor(total, []) };
    }
    if (kind < 17) {
      // Fornecedor novo, lido pela IA: dúvidas no vencimento e sem categoria.
      return {
        ...base,
        supplier: { id: null, name: "Fornecedor Novo Exemplo, Lda", nif: `5${String(10_000_000 + (h % 89_999_999)).padStart(8, "0")}` },
        categoryId: null,
        categoryFromHistory: false,
        readSource: "ai",
        lowConfidenceFields: ["dueDate", "category"],
        sendToStock: null,
        qrVat: null,
      };
    }
    // Conhecido por modelo do fornecedor, com linhas de categorias diferentes.
    const s = this.suppliers[0]!;
    const half = Math.round(total / 2);
    return {
      ...base,
      supplier: { ...s },
      categoryId: null,
      categoryFromHistory: false,
      readSource: "layout",
      lowConfidenceFields: [],
      sendToStock: true,
      qrVat: null,
      lines: [
        { id: this.nextId("line"), description: "Mercadoria diversa", quantity: 1, unitCents: half, vatRate: 23, totalCents: half, categoryId: "cat-mercadorias" },
        { id: this.nextId("line"), description: "Caixas de cartão", quantity: 1, unitCents: total - half, vatRate: 23, totalCents: total - half, categoryId: "cat-embalagens" },
      ],
    };
  }
}

export class InMemoryDocumentIntakeAdapter implements DocumentIntakePort {
  private readonly store: InMemoryFinanceStore;
  constructor(store: InMemoryFinanceStore) {
    this.store = store;
  }
  async submit(files: IncomingFile[]): Promise<{ accepted: ReceivedDocument[]; rejected: FileRejection[] }> {
    return { accepted: this.store.enqueue(files, "upload"), rejected: [] };
  }
  async list(): Promise<ReceivedDocument[]> {
    return this.store.documents;
  }
  async retry(documentId: string): Promise<void> {
    this.store.retry(documentId);
  }
  async cancel(documentId: string): Promise<void> {
    this.store.cancel(documentId);
  }
  async readWithAi(documentId: string): Promise<void> {
    this.store.retry(documentId);
  }
  async startManualEntry(documentId: string): Promise<string> {
    return this.store.startManualEntry(documentId);
  }
  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }
}

export class InMemoryInvoiceApiAdapter implements InvoiceApiPort {
  private readonly store: InMemoryFinanceStore;
  constructor(store: InMemoryFinanceStore) {
    this.store = store;
  }
  async list(): Promise<FinanceInvoice[]> {
    return linkDuplicates(this.store.invoices);
  }
  async get(id: string): Promise<FinanceInvoice | null> {
    return (await this.list()).find((i) => i.id === id) ?? null;
  }
  async saveDraft(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    this.replace(invoice);
    return invoice;
  }
  async confirm(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    let supplier = invoice.supplier;
    if (supplier.id === null) {
      const nif = normalizeNif(supplier.nif);
      const existing = nif ? this.store.suppliers.find((s) => normalizeNif(s.nif) === nif) : undefined;
      const created: Supplier = existing ?? { id: this.store.nextId("sup"), name: supplier.name.trim(), nif };
      if (!existing) this.store.suppliers = [...this.store.suppliers, created];
      supplier = { ...created };
    }
    const now = new Date().toISOString();
    const before = this.store.invoices.find((i) => i.id === invoice.id);
    const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
    const events = [
      // Rasto de auditoria das correções (o documento original nunca muda).
      ...invoice.lines
        .filter((l) => l.addedToReconcile && !before?.lines.some((b) => b.id === l.id))
        .map((l) => ({ at: now, label: `Linha acrescentada para acertar com o total${invoice.readSource === "qr_at" ? " do QR da AT" : ""}: «${l.description}», ${eur(l.totalCents)} a ${l.vatRate}%`, by: DEMO_USER })),
      ...(before && before.totalCents !== invoice.totalCents ? [{ at: now, label: `Total corrigido à mão: ${eur(before.totalCents)} → ${eur(invoice.totalCents)}`, by: DEMO_USER }] : []),
      { at: now, label: invoice.reviewStatus === "confirmed" ? "Alterada" : "Confirmada", by: DEMO_USER },
    ];
    const confirmed: FinanceInvoice = { ...invoice, supplier, reviewStatus: "confirmed", history: [...invoice.history, ...events] };
    this.replace(confirmed);
    return confirmed;
  }
  async registerPayment(command: RegisterPaymentCommand): Promise<FinanceInvoice> {
    const invoice = this.store.invoices.find((i) => i.id === command.invoiceId);
    if (!invoice) throw new Error("Fatura não encontrada");
    const label = command.method === "off_bank" ? "Pagamento registado — fora do banco" : "Pagamento registado — conta da empresa";
    const updated: FinanceInvoice = {
      ...invoice,
      manualPayment: { method: command.method, date: command.date },
      history: [...invoice.history, { at: new Date().toISOString(), label, by: DEMO_USER }],
    };
    this.replace(updated);
    return updated;
  }
  refresh(): void {
    this.store.emit();
  }
  async deleteDraft(invoiceId: string, options: DeleteDraftOptions): Promise<void> {
    void options;
    this.store.invoices = this.store.invoices.filter((i) => i.id !== invoiceId);
    this.store.emit();
  }
  /** Simulado: sugere a categoria da fatura às linhas vazias. */
  async suggestCategories(invoiceId: string): Promise<CategorySuggestion[]> {
    const invoice = this.store.invoices.find((i) => i.id === invoiceId);
    if (!invoice?.categoryId) return [];
    return invoice.lines.filter((l) => l.categoryId === null && !l.addedToReconcile && l.description.trim()).map((l) => ({ lineId: l.id, categoryId: invoice.categoryId! }));
  }
  /** Simulado: a «IA» devolve uma linha por taxa com a descrição do documento. */
  async readLines(invoiceId: string): Promise<FinanceInvoice> {
    const invoice = this.store.invoices.find((i) => i.id === invoiceId);
    if (!invoice) throw new Error("Fatura não encontrada");
    const net = invoice.totalCents - invoice.vatCents;
    const updated: FinanceInvoice = { ...invoice, lines: [{ id: this.store.nextId("line"), description: "Linha lida pela IA (simulada)", quantity: 1, unitCents: net, vatRate: net ? Math.round((invoice.vatCents / net) * 100) : 0, totalCents: invoice.totalCents, categoryId: invoice.categoryId }] };
    this.replace(updated);
    return updated;
  }
  async openDocument(invoiceId: string): Promise<InvoiceDocument | null> {
    const invoice = this.store.invoices.find((i) => i.id === invoiceId);
    if (!invoice) return null;
    const isImage = /\.(jpe?g|png)$/i.test(invoice.documentName);
    if (invoice.documentUrl) return { url: invoice.documentUrl, kind: isImage ? "image" : "pdf", fileName: invoice.documentName };
    // Dados de demonstração: PDF fictício gerado uma vez por fatura.
    if (typeof URL.createObjectURL !== "function") return null;
    const cached = this.pdfCache.get(invoiceId);
    const url = cached ?? URL.createObjectURL(simulatedInvoicePdf(invoice));
    this.pdfCache.set(invoiceId, url);
    return { url, kind: "pdf", fileName: invoice.documentName };
  }
  private readonly pdfCache = new Map<string, string>();
  async listCategories(): Promise<Category[]> {
    return this.store.categories;
  }
  async listSuppliers(): Promise<Supplier[]> {
    return this.store.suppliers;
  }
  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }
  private replace(invoice: FinanceInvoice): void {
    this.store.invoices = this.store.invoices.map((i) => (i.id === invoice.id ? invoice : i));
    this.store.emit();
  }
}

export class InMemoryFinanceSettingsAdapter implements FinanceSettingsPort {
  private readonly store: InMemoryFinanceStore;
  constructor(store: InMemoryFinanceStore) {
    this.store = store;
  }
  async get(): Promise<FinanceSettings> {
    return this.store.settings;
  }
  async save(settings: FinanceSettings): Promise<FinanceSettings> {
    this.store.settings = settings;
    this.store.emit();
    return this.store.settings;
  }
}

/** Quantas faturas/linhas usam cada subcategoria (para decidir apagar vs desativar). */
export function usageOf(invoices: FinanceInvoice[]): Record<string, number> {
  const usage: Record<string, number> = {};
  const add = (id: string | null) => {
    if (id) usage[id] = (usage[id] ?? 0) + 1;
  };
  for (const inv of invoices) {
    add(inv.categoryId);
    for (const l of inv.lines) if (l.categoryId !== inv.categoryId) add(l.categoryId);
  }
  return usage;
}

export class InMemoryCategoryCatalogAdapter implements CategoryCatalogPort {
  private readonly store: InMemoryFinanceStore;
  constructor(store: InMemoryFinanceStore) {
    this.store = store;
  }
  async get(): Promise<CategoryCatalog> {
    return { ...this.store.catalog, usage: usageOf(this.store.invoices) };
  }
  async saveGroup(group: CategoryGroup): Promise<void> {
    const c = this.store.catalog;
    const exists = c.groups.some((g) => g.id === group.id);
    this.store.catalog = { ...c, groups: exists ? c.groups.map((g) => (g.id === group.id ? group : g)) : [...c.groups, group] };
    this.store.emit();
  }
  async saveSubcategory(sub: Subcategory): Promise<void> {
    const c = this.store.catalog;
    const exists = c.subcategories.some((x) => x.id === sub.id);
    this.store.catalog = { ...c, subcategories: exists ? c.subcategories.map((x) => (x.id === sub.id ? sub : x)) : [...c.subcategories, sub] };
    this.store.emit();
  }
  async deleteSubcategory(id: string): Promise<void> {
    this.store.catalog = { ...this.store.catalog, subcategories: this.store.catalog.subcategories.filter((x) => x.id !== id) };
    this.store.emit();
  }
  newId(prefix: "grp" | "sub"): string {
    return this.store.nextId(prefix);
  }
}

const eurText = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;

/** Junta um pagamento à mão ao que já havia (parciais somam; `settlesAll` = fica sem nada em falta). */
export function mergeManualPayment(prev: ManualPayment | null, moneyCents: number, settlesAll: boolean, payment: { method: PaymentMethod; date: string }, transferId?: string): ManualPayment {
  const amountCents = settlesAll ? undefined : (prev?.amountCents ?? 0) + moneyCents;
  return { method: payment.method, date: payment.date, ...(amountCents !== undefined ? { amountCents } : {}), ...(transferId ? { transferId } : {}) };
}

export class InMemoryPayablesAdapter implements PayablesPort {
  private readonly store: InMemoryFinanceStore;
  constructor(store: InMemoryFinanceStore) {
    this.store = store;
  }
  async listObligations(): Promise<Obligation[]> {
    return this.store.obligations;
  }
  async bankBalance() {
    return this.store.bankBalance;
  }
  async statementsCoverUntil(): Promise<string | null> {
    return this.store.statementsCoverUntil;
  }
  async createCommitment(d: CommitmentDraft): Promise<string> {
    const id = this.store.nextId("cmt");
    const supplier = d.supplierId ? this.store.suppliers.find((x) => x.id === d.supplierId) : undefined;
    this.store.obligations = [
      ...this.store.obligations,
      { id, origin: { kind: "commitment", documentName: d.documentName }, supplierId: d.supplierId, payeeName: supplier?.name ?? d.payeeName, categoryId: d.categoryId, dueDate: d.dueDate, amountCents: d.amountCents, estimated: false, invoiceId: null, bankMatchedCents: 0, manualPayment: null, cancelled: false, suggestedInvoiceIds: [], createdOn: new Date().toISOString().slice(0, 10) },
    ];
    this.store.emit();
    return id;
  }
  async cancelObligation(id: string): Promise<void> {
    this.store.obligations = this.store.obligations.map((o) => (o.id === id ? { ...o, cancelled: true } : o));
    this.store.emit();
  }
  async applyBatchPayment(plan: BatchPlan, payment: { method: PaymentMethod; date: string; mode: "single" | "each" }): Promise<void> {
    const transferId = payment.mode === "single" && payment.method === "company_account" ? this.store.nextId("trf") : undefined;
    const now = new Date().toISOString();
    for (const line of plan.lines) {
      if (line.kind === "invoice") {
        this.store.invoices = this.store.invoices.map((inv) => {
          if (inv.id !== line.sourceId) return inv;
          const events = [];
          if (line.compensatedCents > 0) events.push({ at: now, label: `Compensada por nota de crédito: ${eurText(line.compensatedCents)}`, by: DEMO_USER });
          if (line.moneyCents > 0)
            events.push({ at: now, label: `Pagamento registado — ${payment.method === "off_bank" ? "fora do banco" : "conta da empresa"}: ${eurText(line.moneyCents)}${transferId ? " (uma transferência para o lote)" : ""}`, by: DEMO_USER });
          return {
            ...inv,
            creditAppliedCents: (inv.creditAppliedCents ?? 0) + line.compensatedCents,
            manualPayment: line.moneyCents > 0 ? mergeManualPayment(inv.manualPayment, line.moneyCents, line.settlesAll, payment, transferId) : inv.manualPayment,
            history: [...inv.history, ...events],
          };
        });
      } else {
        this.store.obligations = this.store.obligations.map((o) =>
          o.id === line.sourceId ? { ...o, manualPayment: mergeManualPayment(o.manualPayment, line.moneyCents, line.settlesAll, payment, transferId) } : o,
        );
      }
    }
    for (const c of plan.credits) {
      this.store.invoices = this.store.invoices.map((inv) =>
        inv.id === c.sourceId ? { ...inv, creditAppliedCents: (inv.creditAppliedCents ?? 0) + c.appliedCents, history: [...inv.history, { at: now, label: `Aplicada a faturas: ${eurText(c.appliedCents)}`, by: DEMO_USER }] } : inv,
      );
    }
    this.store.emit();
  }
  async linkInvoice(obligationId: string, invoiceId: string): Promise<void> {
    const o = this.store.obligations.find((x) => x.id === obligationId);
    if (!o) return;
    const now = new Date().toISOString();
    this.store.invoices = this.store.invoices.map((inv) => {
      if (inv.id !== invoiceId) return inv;
      // O que já estava pago na ocorrência (ex.: débito direto) passa para a fatura.
      const carry = !inv.manualPayment && inv.bankMatchedCents === 0 && (o.manualPayment || o.bankMatchedCents > 0);
      const label = o.origin.kind === "occurrence" ? `Associada à recorrência «${o.origin.recurrenceName}» (${o.origin.period})` : "Associada a um compromisso pontual";
      return {
        ...inv,
        ...(carry ? { manualPayment: o.manualPayment, bankMatchedCents: o.bankMatchedCents } : {}),
        history: [...inv.history, { at: now, label, by: DEMO_USER }],
      };
    });
    this.store.obligations = this.store.obligations.map((x) =>
      x.id === obligationId ? { ...x, invoiceId, suggestedInvoiceIds: [] } : { ...x, suggestedInvoiceIds: x.suggestedInvoiceIds.filter((id) => id !== invoiceId) },
    );
    this.store.emit();
  }
  async dismissSuggestion(obligationId: string, invoiceId: string): Promise<void> {
    this.store.obligations = this.store.obligations.map((o) => (o.id === obligationId ? { ...o, suggestedInvoiceIds: o.suggestedInvoiceIds.filter((id) => id !== invoiceId) } : o));
    this.store.emit();
  }
  async setInvoiceDueDate(invoiceId: string, dueDate: string): Promise<void> {
    const now = new Date().toISOString();
    this.store.invoices = this.store.invoices.map((inv) => (inv.id === invoiceId ? { ...inv, dueDate, history: [...inv.history, { at: now, label: `Vencimento definido: ${dueDate.split("-").reverse().join("/")}`, by: DEMO_USER }] } : inv));
    this.store.emit();
  }
}

const DAY = 86_400_000;
const dayOf = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));

/**
 * «Servidor» em memória das sugestões do banco: a mesma ideia da regra do backend, simplificada
 * (valor pelo que falta ±1 €; nome do fornecedor na descrição = nível 1; ≤ 30 dias de uma data da
 * fatura = nível 2; senão nível 3; um movimento só vai para uma fatura).
 */
export class InMemoryBankSuggestionsAdapter implements BankSuggestionsPort {
  private readonly store: InMemoryFinanceStore;
  private readonly today: () => string;
  constructor(store: InMemoryFinanceStore, today: () => string) {
    this.store = store;
    this.today = today;
  }
  async suggest(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>> {
    const today = this.today();
    const pairs: Array<{ invoiceId: string; s: BankPaymentSuggestion; days: number }> = [];
    for (const inv of this.store.invoices.filter((i) => invoiceIds.includes(i.id))) {
      const state = paymentStateOf(inv, today);
      // «A confirmar no banco»: procura-se o que o banco ainda não cobriu (o pagamento à mão).
      const open = state.kind === "paid_pending_bank" ? Math.max(0, inv.totalCents - inv.bankMatchedCents) : outstandingCents(state);
      const tokens = inv.supplier.name.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^A-Z0-9]+/).filter((t) => t.length > 3);
      const dates = [state.kind === "paid_pending_bank" ? state.paidOn : null, inv.dueDate, inv.issueDate].filter((d): d is string => !!d);
      for (const m of this.store.freeMovements) {
        if (Math.abs(m.amountCents - open) > 100 || dayOf(m.date) < dayOf(inv.issueDate) - 3 * DAY) continue;
        const days = Math.min(...dates.map((d) => Math.abs(dayOf(m.date) - dayOf(d)) / DAY));
        const named = tokens.some((t) => m.description.toUpperCase().includes(t));
        const tier = named ? 1 : days <= 30 ? 2 : 3;
        pairs.push({ invoiceId: inv.id, days, s: { movementId: m.id, date: m.date, description: m.description, amountCents: m.amountCents, tier, confidence: tier === 1 ? 0.95 : tier === 2 ? 0.75 : 0.6 } });
      }
    }
    pairs.sort((a, b) => a.s.tier - b.s.tier || a.days - b.days);
    const used = new Set<string>();
    const out: Record<string, BankPaymentSuggestion[]> = {};
    for (const p of pairs) {
      if (used.has(p.s.movementId)) continue;
      const list = (out[p.invoiceId] ??= []);
      if (list.length >= 3) continue;
      used.add(p.s.movementId);
      list.push(p.s);
    }
    return out;
  }
  /** Como o servidor: movimento compatível → confirmar; extrato até 5 dias depois do pagamento sem ele → aviso. */
  async pendingConfirmations(): Promise<PendingBankConfirmation[]> {
    const today = this.today();
    const pending = this.store.invoices.filter((i) => i.documentType === "invoice" && paymentStateOf(i, today).kind === "paid_pending_bank");
    const found = await this.suggest(pending.map((i) => i.id));
    const cover = this.store.statementsCoverUntil;
    return pending.map((inv) => {
      const st = paymentStateOf(inv, today);
      const paidAt = st.kind === "paid_pending_bank" ? st.paidOn : inv.issueDate;
      const until = new Date(dayOf(paidAt) + 5 * DAY).toISOString().slice(0, 10);
      const suggestions = found[inv.id] ?? [];
      const state = suggestions.length > 0 ? "movement_found" : cover && cover >= until ? "no_movement_in_statement" : "waiting_statement";
      return { invoiceId: inv.id, supplierId: inv.supplier.id, supplierName: inv.supplier.name, invoiceNumber: inv.number, paidAt, openCents: Math.max(0, inv.totalCents - inv.bankMatchedCents), state, suggestions };
    });
  }
  async confirm(invoiceId: string, s: BankPaymentSuggestion): Promise<void> {
    const inv = this.store.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error("Fatura não encontrada");
    if (!this.store.freeMovements.some((m) => m.id === s.movementId)) throw new Error("Este movimento já foi conciliado.");
    this.store.freeMovements = this.store.freeMovements.filter((m) => m.id !== s.movementId);
    const updated: FinanceInvoice = {
      ...inv,
      bankMatchedCents: inv.bankMatchedCents + s.amountCents,
      bankMovements: [...inv.bankMovements, { date: s.date, account: DEMO_ACCOUNT, description: s.description, amountCents: s.amountCents }],
      history: [...inv.history, { at: new Date().toISOString(), label: "Conciliada com um movimento do banco (sugestão)", by: DEMO_USER }],
    };
    this.store.invoices = this.store.invoices.map((i) => (i.id === invoiceId ? updated : i));
    this.store.emit();
  }
}
