import { apiGet } from "../../../../lib/api.ts";
import type { Category, FinanceInvoice, InvoiceLine, OriginChannel, Supplier } from "../../domain/entities/invoice.ts";
import type { PaymentMethod } from "../../domain/entities/payment-state.ts";
import type { FileRejection, ReceivedDocument, ReceivedDocumentStatus } from "../../domain/entities/received-document.ts";
import type { DocumentIntakePort, IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import type { FinanceSettings, FinanceSettingsPort } from "../../domain/ports/out/finance-settings.port.ts";
import type { CategoryCatalogPort } from "../../domain/ports/out/category-catalog.port.ts";
import type { CategoryCatalog, CategoryGroup, Subcategory } from "../../domain/entities/category-catalog.ts";
import { invoiceCategories } from "../../domain/services/category-rules.ts";
import { FAKE_DRE_LINES } from "./fake-data.ts";
import { mergeManualPayment, usageOf } from "./in-memory-finance.adapters.ts";
import type { CommitmentDraft, Obligation } from "../../domain/entities/obligation.ts";
import type { PayablesPort } from "../../domain/ports/out/payables.port.ts";
import type { BatchPlan } from "../../domain/services/batch-payment.ts";
import type { CategorySuggestion, DeleteDraftOptions, InvoiceApiPort, InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import { linkDuplicates } from "../../domain/services/duplicates.ts";
import type { RegisterPaymentCommand } from "../../domain/services/invoice-sheet.ts";
import type { BankPaymentSuggestion, BankSuggestionsPort, PendingBankConfirmation } from "../../domain/ports/out/bank-suggestions.port.ts";

/**
 * Dados REAIS (API do backend), SÓ DE LEITURA — para ver o protótipo com as faturas verdadeiras de um
 * mês. O backend local usa a base de dados de produção: por isso nada é escrito. Confirmar, guardar e
 * registar pagamento ficam numa camada local (no browser) e perdem-se ao recarregar; carregar
 * ficheiros está desligado.
 *
 * Contrato usado (GET, já existentes): /api/invoices, /api/invoices/lines,
 * /api/bank-statements/invoices/open-balances, /api/bank-statements/invoices/:id/movements,
 * /api/financial-base/{cost-center-groups,cost-center-categories,suppliers}, /api/invoices/email-intake,
 * /api/bank-statements/invoices/payment-suggestions.
 */

// ── DTOs do backend (só os campos usados) ──
export interface InvoiceDto {
  id: string;
  supplierId: string | null;
  supplierName: string;
  supplierNifSnapshot: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  paidAt: string | null;
  totalVat: number;
  totalWithVat: number;
  documentType: "invoice" | "credit_note";
  status: string;
  attachmentUrl: string | null;
  source: "manual" | "pdf_import" | "image_import";
  aiConfidence: number | null;
  isPossibleDuplicate?: boolean;
  costCenterCategoryId: string | null;
  reconciliationStatus: "none" | "pending_reconciliation" | "partially_reconciled" | "reconciled";
  paymentMethod: string | null;
  stockReviewOverride: "auto" | "force_create" | "force_skip" | string;
  createdAt: string;
  updatedAt: string;
  obligation?: unknown;
  intakeSource?: "email" | null;
}
export interface LineDto {
  id: string;
  invoiceId: string;
  description: string;
  quantity: number;
  unitCostWithoutVat: number;
  vatRate: number;
  totalWithVat: number;
  costCenterCategoryId: string | null;
}
interface MovementDto {
  movementId: string;
  bookingDate: string;
  description: string;
  allocatedAmountCents: number;
}
interface GroupDto { id: string; name: string; isActive: boolean }
interface CategoryDto { id: string; groupId: string; name: string; isActive: boolean; stockReviewPolicy?: string }
interface SupplierDto { id: string; name: string; nif: string | null }
interface EmailIntakeDto {
  address: { email: string } | null;
  recent: Array<{ id: string; filename: string; sender: string | null; receivedAt: string; status: string; retrying: boolean; invoiceId: string | null; message: string | null }>;
}

const TO_REVIEW = new Set(["draft_ai", "pending_review"]);
const ymd = (s: string | null) => (s ? s.slice(0, 10) : null);

function channelOf(i: InvoiceDto): OriginChannel {
  if (i.intakeSource === "email") return "email";
  if (i.source === "image_import") return "photo";
  if (i.source === "manual") return "manual";
  return "upload";
}

function manualMethod(paymentMethod: string | null): PaymentMethod {
  return paymentMethod && /cash|numer|dinheiro|caixa/i.test(paymentMethod) ? "off_bank" : "company_account";
}

/** O que o backend já tem, no formato do protótipo. Campos sem equivalente ficam vazios/neutros. */
export function toFinanceInvoice(i: InvoiceDto, lines: LineDto[], openCents: number | undefined, senders: Map<string, string>): FinanceInvoice {
  const total = i.totalWithVat;
  const matched = i.documentType === "credit_note" ? (i.reconciliationStatus === "reconciled" ? total : 0) : openCents === undefined ? 0 : Math.max(0, total - openCents);
  const bankCovers = matched !== 0;
  const paidNoBank = i.status === "paid" && !bankCovers;
  const created = i.createdAt;
  const emailFrom = senders.get(i.id) ?? null;
  return {
    id: i.id,
    documentType: i.documentType,
    reviewStatus: TO_REVIEW.has(i.status) ? "to_review" : "confirmed",
    supplier: { id: i.supplierId, name: i.supplierName, nif: i.supplierNifSnapshot },
    number: i.invoiceNumber,
    issueDate: ymd(i.invoiceDate)!,
    dueDate: ymd(i.dueDate),
    totalCents: total,
    vatCents: i.totalVat,
    categoryId: i.costCenterCategoryId,
    categoryFromHistory: false,
    lines: lines.map<InvoiceLine>((l) => ({
      id: l.id,
      description: l.description,
      quantity: l.quantity,
      unitCents: l.unitCostWithoutVat,
      vatRate: l.vatRate,
      totalCents: l.totalWithVat,
      categoryId: l.costCenterCategoryId,
    })),
    // O backend ainda não guarda como foi lida (QR/modelo/IA) nem o IVA por taxa do QR.
    readSource: i.source === "manual" ? "unknown" : i.aiConfidence !== null ? "ai" : "unknown",
    lowConfidenceFields: [],
    documentName: i.attachmentUrl ? decodeURIComponent(i.attachmentUrl.split("/").pop() ?? "documento") : `${i.invoiceNumber}.pdf`,
    documentUrl: i.attachmentUrl,
    sendToStock: i.stockReviewOverride === "force_create" ? true : i.stockReviewOverride === "force_skip" ? false : null,
    possibleDuplicateOf: i.isPossibleDuplicate ? "?" : null,
    bankMatchedCents: matched,
    manualPayment: paidNoBank ? { method: manualMethod(i.paymentMethod), date: ymd(i.paidAt) ?? ymd(i.updatedAt)! } : null,
    origin: { channel: channelOf(i), at: created, by: null, emailFrom },
    bankMovements: [],
    history: [
      { at: created, label: emailFrom ? `Recebida por email de ${emailFrom}` : "Registada na app", by: null },
      ...(i.paidAt ? [{ at: `${ymd(i.paidAt)}T12:00:00.000Z`, label: bankCovers ? "Paga (conciliada com o banco)" : "Marcada como paga", by: null }] : []),
    ],
    qrVat: null,
  };
}

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(run));
}

/** Leituras partilhadas pelos três adapters (cache + camada local das alterações). */
export class HttpReadOnlyFinanceSource {
  readonly from: string;
  readonly to: string;
  protected cache: Promise<{ invoices: FinanceInvoice[]; catalog: Omit<CategoryCatalog, "usage">; suppliers: Supplier[]; intake: EmailIntakeDto | null }> | null = null;
  /** Catálogo alterado no protótipo (só no browser). */
  catalogOverlay: Omit<CategoryCatalog, "usage"> | null = null;
  /** Alterações feitas no protótipo: só no browser, nunca enviadas. */
  readonly overlay = new Map<string, FinanceInvoice>();
  /** Faturas apagadas no protótipo (só escondidas no browser). */
  readonly removed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  /**
   * Movimentos do banco de cada fatura conciliada já na lista (um pedido por fatura). O ecrã a sério
   * desliga: pede-os só ao abrir a ficha (2026-12-06: eram 95 pedidos, 16 rondas, por cada entrada).
   */
  protected eagerBankMovements = true;
  /** F6: o que de outra área não carregou (mensagem exata), para a página avisar em vez de cair. */
  private bankWarning: string | null = null;

  constructor(from: string, to: string) {
    this.from = from;
    this.to = to;
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  emit(): void {
    for (const l of this.listeners) l();
  }

  load() {
    if (!this.cache) {
      // Uma falha não fica guardada: a próxima leitura volta a tentar.
      const attempt: Promise<Awaited<ReturnType<HttpReadOnlyFinanceSource["fetchAll"]>>> = this.fetchAll().catch((e: unknown) => {
        if (this.cache === attempt) this.cache = null;
        throw e;
      });
      this.cache = attempt;
    }
    return this.cache;
  }

  /** Avisos da última leitura (ex.: Bancos sem resposta). */
  warnings(): string[] {
    return this.bankWarning ? [this.bankWarning] : [];
  }

  /**
   * Volta a ler em segundo plano SEM esvaziar: a UI continua a mostrar o que tem e troca quando chega
   * (ao voltar a Faturas com o ecrã guardado). Uma escrita entretanto (`invalidate`) ganha.
   */
  revalidate(): void {
    if (!this.cache) return;
    const before = this.cache;
    const next = this.fetchAll();
    void next.then(
      () => {
        if (this.cache !== before) return;
        this.cache = next;
        this.overlay.clear();
        this.removed.clear();
        this.emit();
      },
      () => undefined,
    );
  }

  /** Volta a ler tudo na próxima leitura (depois de uma escrita no servidor) e avisa a UI. */
  invalidate(): void {
    this.cache = null;
    this.overlay.clear();
    this.removed.clear();
    this.emit();
  }

  /** As faturas a carregar: as do mês de referência e todas as por rever. O ecrã a sério carrega todas. */
  protected async fetchInvoiceDtos(): Promise<InvoiceDto[]> {
    const [month, drafts, reviews] = await Promise.all([
      apiGet<InvoiceDto[]>(`/api/invoices?from=${this.from}&to=${this.to}`),
      apiGet<InvoiceDto[]>(`/api/invoices?status=draft_ai`),
      apiGet<InvoiceDto[]>(`/api/invoices?status=pending_review`),
    ]);
    return [...month, ...drafts, ...reviews];
  }

  /** DTO do backend → fatura do protótipo (o ecrã a sério acrescenta o que a API já devolve). */
  protected mapInvoice(i: InvoiceDto, lines: LineDto[], openCents: number | undefined, senders: Map<string, string>): FinanceInvoice {
    return toFinanceInvoice(i, lines, openCents, senders);
  }

  private async fetchAll() {
    const [invoiceDtos, allLines, groups, cats, sups, intake] = await Promise.all([
      this.fetchInvoiceDtos(),
      apiGet<LineDto[]>(`/api/invoices/lines`),
      apiGet<GroupDto[]>(`/api/financial-base/cost-center-groups`),
      apiGet<CategoryDto[]>(`/api/financial-base/cost-center-categories`),
      apiGet<SupplierDto[]>(`/api/financial-base/suppliers`),
      apiGet<EmailIntakeDto>(`/api/invoices/email-intake`).catch(() => null),
    ]);
    const byId = new Map<string, InvoiceDto>();
    for (const i of invoiceDtos) if (i.status !== "cancelled" && !i.obligation) byId.set(i.id, i);
    const dtos = [...byId.values()];

    // Saldos pelo banco (outra área): se falharem, as faturas aparecem na mesma, com aviso (F6).
    const open: Record<string, number> = {};
    const ids = dtos.filter((i) => i.documentType === "invoice").map((i) => i.id);
    this.bankWarning = null;
    try {
      for (let k = 0; k < ids.length; k += 80) {
        Object.assign(open, await apiGet<Record<string, number>>(`/api/bank-statements/invoices/open-balances?ids=${ids.slice(k, k + 80).join(",")}`));
      }
    } catch (e) {
      for (const k of Object.keys(open)) delete open[k];
      this.bankWarning = `Não foi possível ler os pagamentos do banco (${e instanceof Error ? e.message : String(e)}). As faturas pagas pelo banco podem aparecer como por pagar ou a confirmar até voltar a carregar.`;
    }
    const linesBy = new Map<string, LineDto[]>();
    for (const l of allLines) if (byId.has(l.invoiceId)) linesBy.set(l.invoiceId, [...(linesBy.get(l.invoiceId) ?? []), l]);
    const senders = new Map<string, string>();
    for (const a of intake?.recent ?? []) if (a.invoiceId && a.sender) senders.set(a.invoiceId, a.sender);

    // Cada duplicada aponta para a outra (o ecrã diz qual é e oferece apagar).
    const invoices = linkDuplicates(dtos.map((i) => this.mapInvoice(i, linesBy.get(i.id) ?? [], open[i.id], senders)));

    // Movimentos do banco só das que têm alguma coisa conciliada.
    const reconciled = this.eagerBankMovements ? invoices.filter((i) => i.bankMatchedCents !== 0) : [];
    await inBatches(reconciled, 6, async (inv) => {
      const movs = await apiGet<MovementDto[]>(`/api/bank-statements/invoices/${encodeURIComponent(inv.id)}/movements`).catch(() => []);
      inv.bankMovements = movs.map((m) => ({ date: m.bookingDate, account: "Banco", description: m.description, amountCents: m.allocatedAmountCents }));
      for (const m of movs) inv.history.push({ at: `${m.bookingDate}T08:00:00.000Z`, label: "Movimento do banco associado", by: null });
      inv.history.sort((a, b) => a.at.localeCompare(b.at));
    });

    // Catálogo real; regras que ainda não existem no backend (IVA, linha da DRE) com valores de partida.
    const dreLines = [...FAKE_DRE_LINES];
    const catalog: Omit<CategoryCatalog, "usage"> = {
      modelName: "Restauração",
      dreLines,
      groups: groups.filter((g) => g.isActive).map((g) => ({ id: g.id, name: g.name, dreLine: dreLines.find((l) => l === g.name) ?? "Outros gastos" })),
      subcategories: cats.map((c) => ({ id: c.id, groupId: c.groupId, name: c.name, vat: { kind: "full" }, stockByDefault: c.stockReviewPolicy === "CREATE_REVIEW", active: c.isActive })),
    };
    const suppliers: Supplier[] = sups.map((s) => ({ id: s.id, name: s.name, nif: s.nif }));
    return { invoices, catalog, suppliers, intake };
  }

  async catalog(): Promise<Omit<CategoryCatalog, "usage">> {
    return this.catalogOverlay ?? (await this.load()).catalog;
  }

  async categories(): Promise<Category[]> {
    return invoiceCategories({ ...(await this.catalog()), usage: {} });
  }

  async invoices(): Promise<FinanceInvoice[]> {
    const { invoices } = await this.load();
    const shown = invoices.filter((i) => !this.removed.has(i.id)).map((i) => this.overlay.get(i.id) ?? i);
    return this.removed.size ? linkDuplicates(shown.map((i) => ({ ...i, duplicateOf: null, possibleDuplicateOf: null }))) : shown;
  }

  remember(inv: FinanceInvoice): FinanceInvoice {
    this.overlay.set(inv.id, inv);
    this.emit();
    return inv;
  }
}

const LOCAL_NOTE = "(só no protótipo — não gravado)";

export class HttpReadOnlyInvoiceApiAdapter implements InvoiceApiPort {
  private readonly src: HttpReadOnlyFinanceSource;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  list(): Promise<FinanceInvoice[]> {
    return this.src.invoices();
  }
  async warnings(): Promise<string[]> {
    return this.src.warnings();
  }
  async get(id: string): Promise<FinanceInvoice | null> {
    return (await this.src.invoices()).find((i) => i.id === id) ?? null;
  }
  async saveDraft(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    return this.src.remember(invoice);
  }
  async confirm(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    const event = { at: new Date().toISOString(), label: `Confirmada ${LOCAL_NOTE}`, by: null };
    return this.src.remember({ ...invoice, reviewStatus: "confirmed", history: [...invoice.history, event] });
  }
  async registerPayment(command: RegisterPaymentCommand): Promise<FinanceInvoice> {
    const inv = await this.get(command.invoiceId);
    if (!inv) throw new Error("Fatura não encontrada");
    const event = { at: new Date().toISOString(), label: `Pagamento registado ${LOCAL_NOTE}`, by: null };
    return this.src.remember({ ...inv, manualPayment: { method: command.method, date: command.date }, history: [...inv.history, event] });
  }
  async readLines(invoiceId: string): Promise<FinanceInvoice> {
    void invoiceId;
    throw new Error("Com dados reais o protótipo é só de leitura.");
  }
  refresh(): void {
    this.src.emit();
  }
  /** Só no browser: a fatura fica escondida até recarregar. */
  async deleteDraft(invoiceId: string, options: DeleteDraftOptions): Promise<void> {
    void options;
    this.src.removed.add(invoiceId);
    this.src.emit();
  }
  /** Só de leitura: não grava sugestões. */
  async suggestCategories(invoiceId: string): Promise<CategorySuggestion[]> {
    void invoiceId;
    return [];
  }
  async openDocument(invoiceId: string): Promise<InvoiceDocument | null> {
    const inv = await this.get(invoiceId);
    if (!inv?.documentUrl) return null;
    return { url: inv.documentUrl, kind: /\.(jpe?g|png)(\?|$)/i.test(inv.documentUrl) ? "image" : "pdf", fileName: inv.documentName };
  }
  async listCategories(): Promise<Category[]> {
    return this.src.categories();
  }
  async listSuppliers(): Promise<Supplier[]> {
    return (await this.src.load()).suppliers;
  }
  subscribe(listener: () => void): () => void {
    return this.src.subscribe(listener);
  }
}

const INTAKE_STATUS: Record<string, ReceivedDocumentStatus> = {
  received: "received",
  processing: "reading",
  imported: "ready",
  duplicate: "duplicate",
  read_error: "read_error",
  rejected: "not_invoice",
};

/** Fila de leitura real = os PDFs recebidos por email (só leitura). Carregar ficheiros está desligado. */
export class HttpReadOnlyIntakeAdapter implements DocumentIntakePort {
  private readonly src: HttpReadOnlyFinanceSource;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async submit(files: IncomingFile[]): Promise<{ accepted: ReceivedDocument[]; rejected: FileRejection[] }> {
    void files;
    throw new Error("Com dados reais o protótipo é só de leitura: carregar faturas está desligado.");
  }
  async list(): Promise<ReceivedDocument[]> {
    const { intake } = await this.src.load();
    return (intake?.recent ?? []).map((a) => ({
      id: a.id,
      fileName: a.filename,
      channel: "email",
      status: INTAKE_STATUS[a.status] ?? "received",
      attempts: 1,
      invoiceId: a.invoiceId,
      errorMessage: a.message,
      autoConfirmed: false,
      receivedAt: a.receivedAt,
    }));
  }
  async retry(): Promise<void> {
    throw new Error("Só leitura.");
  }
  async cancel(): Promise<void> {
    throw new Error("Só leitura.");
  }
  async readWithAi(): Promise<void> {
    throw new Error("Só leitura.");
  }
  async startManualEntry(): Promise<string> {
    throw new Error("Só leitura.");
  }
  subscribe(listener: () => void): () => void {
    return this.src.subscribe(listener);
  }
}

export class HttpReadOnlySettingsAdapter implements FinanceSettingsPort {
  private readonly src: HttpReadOnlyFinanceSource;
  /** Alterações só neste browser (nunca enviadas). */
  private local: Omit<FinanceSettings, "inboundEmailAddress"> = {
    sendInvoicesToStock: true,
    autoConfirmWithQr: false,
    stockModuleActive: true,
    vatPeriodicity: "quarterly",
    branch: "restauracao",
    packages: { deliveryPlatforms: true, salesReconciliation: true, stock: true },
  };
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async get(): Promise<FinanceSettings> {
    const { intake } = await this.src.load();
    return { ...this.local, inboundEmailAddress: intake?.address?.email ?? null };
  }
  async save(settings: FinanceSettings): Promise<FinanceSettings> {
    const { inboundEmailAddress: _ignored, ...rest } = settings;
    void _ignored;
    this.local = rest;
    this.src.emit();
    return this.get();
  }
}

/** Catálogo real, só de leitura: alterações ficam no browser. */
export class HttpReadOnlyCategoryCatalogAdapter implements CategoryCatalogPort {
  private readonly src: HttpReadOnlyFinanceSource;
  private seq = 0;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async get(): Promise<CategoryCatalog> {
    return { ...(await this.src.catalog()), usage: usageOf(await this.src.invoices()) };
  }
  private async put(next: Omit<CategoryCatalog, "usage">) {
    this.src.catalogOverlay = next;
    this.src.emit();
  }
  async saveGroup(group: CategoryGroup): Promise<void> {
    const c = await this.src.catalog();
    const exists = c.groups.some((g) => g.id === group.id);
    await this.put({ ...c, groups: exists ? c.groups.map((g) => (g.id === group.id ? group : g)) : [...c.groups, group] });
  }
  async saveSubcategory(sub: Subcategory): Promise<void> {
    const c = await this.src.catalog();
    const exists = c.subcategories.some((x) => x.id === sub.id);
    await this.put({ ...c, subcategories: exists ? c.subcategories.map((x) => (x.id === sub.id ? sub : x)) : [...c.subcategories, sub] });
  }
  async deleteSubcategory(id: string): Promise<void> {
    const c = await this.src.catalog();
    await this.put({ ...c, subcategories: c.subcategories.filter((x) => x.id !== id) });
  }
  newId(prefix: "grp" | "sub"): string {
    this.seq += 1;
    return `local-${prefix}-${this.seq}`;
  }
}

/**
 * «A pagar» em dados reais, só de leitura: ainda sem ocorrências/compromissos reais (a ligar quando
 * a página for ligada ao backend); pagamentos e vencimentos ficam na camada local do browser.
 */
export class HttpReadOnlyPayablesAdapter implements PayablesPort {
  private readonly src: HttpReadOnlyFinanceSource;
  private local: Obligation[] = [];
  private seq = 0;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async listObligations(): Promise<Obligation[]> {
    return this.local;
  }
  async statementsCoverUntil(): Promise<string | null> {
    return null;
  }
  /** Saldo final do último extrato de cada conta, somado (GET /api/bank-statements). */
  async bankBalance(): Promise<{ balanceCents: number; asOf: string } | null> {
    const list = await apiGet<Array<{ bankAccountId: string | null; accountNumber: string; periodEnd: string; closingBalance: number }>>(`/api/bank-statements`).catch(() => []);
    const latest = new Map<string, { periodEnd: string; closingBalance: number }>();
    for (const s of list) {
      const key = s.bankAccountId ?? s.accountNumber;
      const cur = latest.get(key);
      if (!cur || s.periodEnd > cur.periodEnd) latest.set(key, s);
    }
    if (latest.size === 0) return null;
    const all = [...latest.values()];
    return { balanceCents: all.reduce((t, s) => t + Number(s.closingBalance), 0), asOf: all.map((s) => String(s.periodEnd).slice(0, 10)).sort().at(0)! };
  }
  async createCommitment(d: CommitmentDraft): Promise<string> {
    this.seq += 1;
    const id = `local-cmt-${this.seq}`;
    const name = d.supplierId ? ((await this.src.load()).suppliers.find((s) => s.id === d.supplierId)?.name ?? d.payeeName) : d.payeeName;
    this.local = [...this.local, { id, origin: { kind: "commitment", documentName: d.documentName }, supplierId: d.supplierId, payeeName: name, categoryId: d.categoryId, dueDate: d.dueDate, amountCents: d.amountCents, estimated: false, invoiceId: null, bankMatchedCents: 0, manualPayment: null, cancelled: false, suggestedInvoiceIds: [], createdOn: new Date().toISOString().slice(0, 10) }];
    this.src.emit();
    return id;
  }
  async cancelObligation(id: string): Promise<void> {
    this.local = this.local.map((o) => (o.id === id ? { ...o, cancelled: true } : o));
    this.src.emit();
  }
  async applyBatchPayment(plan: BatchPlan, payment: { method: PaymentMethod; date: string; mode: "single" | "each" }): Promise<void> {
    const invoices = await this.src.invoices();
    const byId = new Map(invoices.map((i) => [i.id, i]));
    for (const line of plan.lines) {
      if (line.kind !== "invoice") {
        this.local = this.local.map((o) => (o.id === line.sourceId ? { ...o, manualPayment: mergeManualPayment(o.manualPayment, line.moneyCents, line.settlesAll, payment) } : o));
        continue;
      }
      const inv = byId.get(line.sourceId);
      if (!inv) continue;
      this.src.overlay.set(inv.id, {
        ...inv,
        creditAppliedCents: (inv.creditAppliedCents ?? 0) + line.compensatedCents,
        manualPayment: line.moneyCents > 0 ? mergeManualPayment(inv.manualPayment, line.moneyCents, line.settlesAll, payment) : inv.manualPayment,
        history: [...inv.history, { at: new Date().toISOString(), label: `Pagamento registado ${LOCAL_NOTE}`, by: null }],
      });
    }
    for (const c of plan.credits) {
      const nc = byId.get(c.sourceId);
      if (nc) this.src.overlay.set(nc.id, { ...nc, creditAppliedCents: (nc.creditAppliedCents ?? 0) + c.appliedCents });
    }
    this.src.emit();
  }
  async linkInvoice(obligationId: string, invoiceId: string): Promise<void> {
    this.local = this.local.map((o) => (o.id === obligationId ? { ...o, invoiceId, suggestedInvoiceIds: [] } : o));
    this.src.emit();
  }
  async dismissSuggestion(obligationId: string, invoiceId: string): Promise<void> {
    this.local = this.local.map((o) => (o.id === obligationId ? { ...o, suggestedInvoiceIds: o.suggestedInvoiceIds.filter((i) => i !== invoiceId) } : o));
    this.src.emit();
  }
  async setInvoiceDueDate(invoiceId: string, dueDate: string): Promise<void> {
    const inv = (await this.src.invoices()).find((i) => i.id === invoiceId);
    if (inv) this.src.remember({ ...inv, dueDate });
  }
}

/**
 * Sugestões do banco REAIS (GET, só leitura). Confirmar fica na camada local: com dados reais o
 * protótipo nunca concilia no servidor — na página definitiva (fase 4) confirmar chama a conciliação.
 */
export class HttpReadOnlyBankSuggestionsAdapter implements BankSuggestionsPort {
  private readonly src: HttpReadOnlyFinanceSource;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async suggest(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>> {
    const out: Record<string, BankPaymentSuggestion[]> = {};
    for (let k = 0; k < invoiceIds.length; k += 80) {
      Object.assign(out, await apiGet<Record<string, BankPaymentSuggestion[]>>(`/api/bank-statements/invoices/payment-suggestions?ids=${invoiceIds.slice(k, k + 80).map(encodeURIComponent).join(",")}`));
    }
    return out;
  }
  pendingConfirmations(): Promise<PendingBankConfirmation[]> {
    return apiGet<PendingBankConfirmation[]>(`/api/bank-statements/invoices/pending-bank-confirmations`);
  }
  async confirm(invoiceId: string, s: BankPaymentSuggestion): Promise<void> {
    const inv = (await this.src.invoices()).find((i) => i.id === invoiceId);
    if (!inv) throw new Error("Fatura não encontrada");
    this.src.remember({
      ...inv,
      bankMatchedCents: inv.bankMatchedCents + s.amountCents,
      bankMovements: [...inv.bankMovements, { date: s.date, account: "Banco", description: s.description, amountCents: s.amountCents }],
      history: [...inv.history, { at: new Date().toISOString(), label: `Conciliada com um movimento do banco ${LOCAL_NOTE}`, by: null }],
    });
  }
}
