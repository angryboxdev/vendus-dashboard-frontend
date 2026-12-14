import { ApiError, apiDeleteNoContent, apiGet, apiPatch, apiPatchNoContent, apiPost, apiPostFormData, apiPut } from "../../../../lib/api.ts";
import type { FinanceInvoice, InvoiceEvent, InvoiceLine, OriginChannel, QrVatRow, ReadSource } from "../../domain/entities/invoice.ts";
import { isStillWorking, type FileRejection, type ReceivedDocument, type ReceivedDocumentStatus } from "../../domain/entities/received-document.ts";
import type { PaymentMethod } from "../../domain/entities/payment-state.ts";
import type { BankPaymentSuggestion, BankSuggestionsPort } from "../../domain/ports/out/bank-suggestions.port.ts";
import type { DocumentIntakePort, IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import type { FinanceSettings, FinanceSettingsPort } from "../../domain/ports/out/finance-settings.port.ts";
import type { CategorySuggestion, ConfirmOptions, DeleteDraftOptions, InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";
import { StockReviewRemovalRequiredError } from "../../domain/entities/errors.ts";
import type { ScreenSwitchPort } from "../../domain/ports/out/screen-switch.port.ts";
import type { RegisterPaymentCommand } from "../../domain/services/invoice-sheet.ts";
import { HttpReadOnlyBankSuggestionsAdapter, HttpReadOnlyFinanceSource, HttpReadOnlyInvoiceApiAdapter, HttpReadOnlyPayablesAdapter, toFinanceInvoice, type InvoiceDto, type LineDto } from "./http-readonly-finance.adapters.ts";
import { fetchRecurrenceObligations } from "./http-recurrence-obligations.ts";
import { PayablesValidationError, type Obligation } from "../../domain/entities/obligation.ts";
import type { BatchPlan } from "../../domain/services/batch-payment.ts";

/**
 * Ecrã de Faturas A SÉRIO (fase 4 do plano `.scratch/faturas-v2-principal`): lê tudo da API e grava
 * pelos MESMOS pedidos que a página atual usa — confirmar (`POST /:id/confirm`), editar uma fatura
 * confirmada (`PATCH /:id` + modo de linhas + linhas), registar pagamento (`PATCH /:id/paid`), a fila
 * de documentos (`/api/invoices/inbox`) e conciliar uma sugestão do banco. Nenhum caminho de escrita
 * novo: o domínio e as regras do servidor são os de sempre (ADR-0047).
 */

/** O que a API acrescenta à fatura desde as fases 1–2 (estado, leitura, origem, pagamentos à mão). */
interface LiveInvoiceDto extends InvoiceDto {
  version?: number;
  entryNumber?: number | null;
  manualPaidCents?: number | null;
  paymentChannel?: PaymentMethod | null;
  reading?: { source: ReadSource; qrVat: Array<{ rate: number | null; baseCents: number; vatCents: number }> | null };
  origin?: { channel: OriginChannel; at: string };
}

/** DTO → fatura: o mesmo da leitura só de leitura, com o que a API já sabe (leitura, origem, pagamentos à mão). */
export function toLiveInvoice(i: LiveInvoiceDto, lines: LineDto[], openCents: number | undefined, senders: Map<string, string>): FinanceInvoice {
  const base = toFinanceInvoice(i, lines, openCents, senders);
  const qr = i.reading?.qrVat;
  const qrVat: QrVatRow[] | null = qr && qr.every((r) => r.rate !== null) ? qr.map((r) => ({ rate: r.rate as number, baseCents: r.baseCents, vatCents: r.vatCents })) : null;
  const ymd = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);
  const channelMethod = i.paymentChannel ?? base.manualPayment?.method ?? "company_account";
  let manualPayment = base.manualPayment ? { ...base.manualPayment, method: channelMethod } : null;
  // Pagamento parcial à mão (fase 1): ainda por pagar, com o valor já registado.
  if (!manualPayment && i.status !== "paid" && i.manualPaidCents && i.manualPaidCents > 0) {
    manualPayment = { method: channelMethod, date: ymd(i.paidAt) ?? i.invoiceDate.slice(0, 10), amountCents: i.manualPaidCents };
  }
  return {
    ...base,
    entryNumber: i.entryNumber ?? null,
    readSource: i.reading?.source ?? base.readSource,
    qrVat: qrVat && qrVat.length ? qrVat : null,
    manualPayment,
    origin: { ...base.origin, channel: i.origin?.channel ?? base.origin.channel, at: i.origin?.at ?? base.origin.at },
  };
}

/** Todas as faturas (não só um mês): o ecrã filtra por período no browser, como a lista atual. */
export class HttpLiveFinanceSource extends HttpReadOnlyFinanceSource {
  constructor() {
    super("0000-01-01", "9999-12-31");
    this.eagerBankMovements = false;
  }
  protected override async fetchInvoiceDtos(): Promise<InvoiceDto[]> {
    return apiGet<InvoiceDto[]>(`/api/invoices`);
  }
  protected override mapInvoice(i: InvoiceDto, lines: LineDto[], openCents: number | undefined, senders: Map<string, string>): FinanceInvoice {
    return toLiveInvoice(i as LiveInvoiceDto, lines, openCents, senders);
  }
}

// ── Comandos para o servidor (o mesmo formato da página atual) ──

/**
 * Linha → pedido. O servidor recalcula a linha pelo preço SEM IVA × quantidade (com os textos lidos do
 * documento: descontos, preços com mais casas). Linha como veio do servidor → segue tal como está (o
 * preço pode ser o de antes do desconto: quantidade × preço > total NÃO quer dizer que traga IVA).
 * Linha com o valor escrito no ecrã (`valueEdited`) ou acrescentada para acertar → o preço sem IVA sai do
 * total (6 casas). Exportada para os testes.
 */
export const toPayloadLine = (l: InvoiceLine) => {
  const net = Math.round(l.quantity * l.unitCents);
  if (!l.valueEdited && !l.addedToReconcile) {
    return {
      description: l.description.trim(),
      quantity: l.quantity,
      unitCostWithoutVat: l.unitCents,
      vatRate: l.vatRate,
      vatAmount: l.totalCents - net,
      totalWithVat: l.totalCents,
      costCenterCategoryId: l.categoryId,
    };
  }
  const quantity = l.quantity > 0 ? l.quantity : 1;
  const lineNet = Math.round(l.totalCents / (1 + l.vatRate / 100));
  const unit = lineNet / quantity / 100;
  return {
    description: l.description.trim(),
    quantity,
    unitCostWithoutVat: Math.round(lineNet / quantity),
    // Preço com 6 casas: «9 × 1,924444» dá a base certa (17,32 €), o que 1,92 € não dá.
    unitPriceText: unit.toFixed(6).replace(".", ","),
    vatRate: l.vatRate,
    vatAmount: l.totalCents - lineNet,
    totalWithVat: l.totalCents,
    costCenterCategoryId: l.categoryId,
  };
};

const stockOverride = (inv: FinanceInvoice) =>
  inv.sendToStock === true ? { stockReviewOverride: "force_create", stockReviewOverrideReason: null } : inv.sendToStock === false ? { stockReviewOverride: "force_skip", stockReviewOverrideReason: "Decidido na revisão (novo ecrã)." } : { stockReviewOverride: "auto", stockReviewOverrideReason: null };

/** Campos comuns a confirmar e a editar. Com linhas, a categoria vai nas linhas (como na página atual). */
function invoiceFields(inv: FinanceInvoice, groupOf: (categoryId: string | null) => string | null) {
  const detailed = inv.lines.length > 0;
  return {
    supplierName: inv.supplier.name.trim(),
    supplierNifSnapshot: inv.supplier.nif?.trim() || null,
    invoiceNumber: inv.number.trim(),
    invoiceDate: inv.issueDate,
    dueDate: inv.dueDate,
    subtotalWithoutVat: inv.totalCents - inv.vatCents,
    totalVat: inv.vatCents,
    totalWithVat: inv.totalCents,
    costCenterGroupId: detailed ? null : groupOf(inv.categoryId),
    costCenterCategoryId: detailed ? null : inv.categoryId,
    ...stockOverride(inv),
  };
}

export class HttpLiveInvoiceApiAdapter extends HttpReadOnlyInvoiceApiAdapter implements InvoiceApiPort {
  private readonly live: HttpLiveFinanceSource;
  constructor(src: HttpLiveFinanceSource) {
    super(src);
    this.live = src;
  }

  private async groupOf(): Promise<(categoryId: string | null) => string | null> {
    const catalog = await this.live.catalog();
    return (id) => (id ? (catalog.subcategories.find((s) => s.id === id)?.groupId ?? null) : null);
  }

  /** Com o histórico do servidor (auditoria + banco + reconstruído das antigas). */
  override async get(id: string): Promise<FinanceInvoice | null> {
    const inv = await super.get(id);
    if (!inv) return null;
    // Histórico e movimentos do banco só desta fatura (a lista não os traz — é o que a torna rápida).
    const [events, movs] = await Promise.all([
      apiGet<Array<{ at: string; label: string; by: string | null }>>(`/api/invoices/${encodeURIComponent(id)}/history`).catch(() => null),
      inv.bankMatchedCents !== 0
        ? apiGet<Array<{ bookingDate: string; description: string; allocatedAmountCents: number }>>(`/api/bank-statements/invoices/${encodeURIComponent(id)}/movements`).catch(() => [])
        : Promise.resolve([]),
    ]);
    return {
      ...inv,
      bankMovements: movs.map((m) => ({ date: m.bookingDate, account: "Banco", description: m.description, amountCents: m.allocatedAmountCents })),
      ...(events ? { history: events.map<InvoiceEvent>((e) => ({ at: e.at, label: e.label, by: e.by })) } : {}),
    };
  }

  override async saveDraft(invoice: FinanceInvoice): Promise<FinanceInvoice> {
    const groupOf = await this.groupOf();
    await apiPost(`/api/invoices/${encodeURIComponent(invoice.id)}/draft`, {
      ...invoiceFields(invoice, groupOf),
      documentType: invoice.documentType,
      lines: invoice.lines.map(toPayloadLine),
      ...(invoice.supplier.id ? { supplierId: invoice.supplier.id } : {}),
    });
    return this.afterWrite(invoice.id);
  }

  override async confirm(invoice: FinanceInvoice, options: ConfirmOptions = {}): Promise<FinanceInvoice> {
    const groupOf = await this.groupOf();
    const fields = invoiceFields(invoice, groupOf);
    if (invoice.reviewStatus === "to_review") {
      await apiPost(`/api/invoices/${encodeURIComponent(invoice.id)}/confirm`, {
        ...fields,
        isDirectDebit: false,
        directDebitDate: null,
        documentType: invoice.documentType,
        saveAsPayable: false,
        markAsPaid: false,
        lines: invoice.lines.map(toPayloadLine),
        ...(invoice.supplier.id ? { supplierId: invoice.supplier.id } : { newSupplier: { name: invoice.supplier.name.trim(), nif: invoice.supplier.nif?.trim() || null } }),
      });
      if (options.refresh === false) return { ...invoice, reviewStatus: "confirmed" };
      return this.afterWrite(invoice.id);
    }
    // Fatura já lançada: o mesmo caminho da edição da página atual.
    let supplierId = invoice.supplier.id;
    if (!supplierId) {
      const created = await apiPost<{ id: string }>(`/api/financial-base/suppliers`, { name: invoice.supplier.name.trim(), nif: invoice.supplier.nif?.trim() || null });
      supplierId = created.id;
    }
    await apiPatch(`/api/invoices/${encodeURIComponent(invoice.id)}`, { ...fields, supplierId });
    const detailed = invoice.lines.length > 0;
    await apiPatch(`/api/invoices/${encodeURIComponent(invoice.id)}/line-detail-mode`, { mode: detailed ? "detailed" : "simple" });
    if (detailed) {
      // As linhas atuais vêm no detalhe da fatura (como na página atual: apagar e voltar a criar).
      const current = (await apiGet<{ lines?: Array<{ id: string }> }>(`/api/invoices/${encodeURIComponent(invoice.id)}`)).lines ?? [];
      for (const l of current) await apiDeleteNoContent(`/api/invoices/${encodeURIComponent(invoice.id)}/lines/${encodeURIComponent(l.id)}`);
      for (const l of invoice.lines.filter((x) => x.description.trim())) await apiPost(`/api/invoices/${encodeURIComponent(invoice.id)}/lines`, toPayloadLine(l));
    }
    return this.afterWrite(invoice.id);
  }

  /** Meio + data (e valor, num pagamento parcial) — o servidor decide se fica paga ou parcial (fase 1). */
  override async registerPayment(command: RegisterPaymentCommand & { amountCents?: number }): Promise<FinanceInvoice> {
    await apiPatch(`/api/invoices/${encodeURIComponent(command.invoiceId)}/paid`, {
      paidAt: command.date,
      channel: command.method,
      ...(command.amountCents !== undefined ? { amountCents: command.amountCents } : {}),
    });
    return this.afterWrite(command.invoiceId);
  }

  /** «Ler linhas»: a IA lê as linhas do ficheiro guardado (só rascunhos). */
  override async readLines(invoiceId: string): Promise<FinanceInvoice> {
    await apiPost(`/api/invoices/${encodeURIComponent(invoiceId)}/read-lines`, {});
    return this.afterWrite(invoiceId);
  }

  /** Categorias sugeridas às linhas vazias (o servidor grava-as). */
  override async suggestCategories(invoiceId: string): Promise<CategorySuggestion[]> {
    const r = await apiPost<{ suggestions: CategorySuggestion[] }>(`/api/invoices/${encodeURIComponent(invoiceId)}/suggest-categories`, {});
    if (r.suggestions.length) this.live.invalidate();
    return r.suggestions;
  }

  override refresh(): void {
    this.live.invalidate();
  }

  /** Apagar um rascunho: o servidor apaga linhas e ficheiro, liberta o número e regista o motivo. */
  override async deleteDraft(invoiceId: string, options: DeleteDraftOptions): Promise<void> {
    const q = new URLSearchParams();
    if (options.reason) q.set("reason", options.reason);
    if (options.confirmRemoveStockReview) q.set("confirmRemoveStockReview", "true");
    try {
      await apiDeleteNoContent(`/api/invoices/${encodeURIComponent(invoiceId)}${q.size ? `?${q.toString()}` : ""}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && (e.data as { requiresConfirmation?: unknown } | undefined)?.requiresConfirmation === true) {
        throw new StockReviewRemovalRequiredError(e.message);
      }
      if (e instanceof ApiError && e.status === 404) return; // já tinha sido apagada
      throw e;
    } finally {
      this.live.invalidate();
    }
  }

  private async afterWrite(id: string): Promise<FinanceInvoice> {
    this.live.invalidate();
    const fresh = await this.get(id);
    if (!fresh) throw new Error("A fatura deixou de existir.");
    return fresh;
  }
}

// ── Fila de documentos recebidos (fase 3) ──

interface InboxDto {
  recent: Array<{ id: string; channel: "upload" | "photo"; filename: string; status: ReceivedDocumentStatus; retrying: boolean; attempts: number; invoiceId: string | null; autoConfirmed: boolean; message: string | null; receivedAt: string; readingSince?: string | null; nextAttemptAt?: string | null; errorCode?: string | null; linesPending?: boolean }>;
}

const BATCH = 20;

export class HttpLiveIntakeAdapter implements DocumentIntakePort {
  private readonly src: HttpLiveFinanceSource;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(src: HttpLiveFinanceSource) {
    this.src = src;
  }

  async submit(files: IncomingFile[], channel: "upload" | "photo" = "upload"): Promise<{ accepted: ReceivedDocument[]; rejected: FileRejection[] }> {
    const accepted: ReceivedDocument[] = [];
    const rejected: FileRejection[] = [];
    // O servidor aceita até 20 ficheiros por pedido (memória): lotes maiores vão em vários pedidos.
    for (let k = 0; k < files.length; k += BATCH) {
      const form = new FormData();
      for (const f of files.slice(k, k + BATCH)) if (f.handle instanceof Blob) form.append("files", f.handle, f.name);
      if (channel === "photo") form.append("channel", "photo");
      const r = await apiPostFormData<{ accepted: InboxDto["recent"]; rejected?: Array<{ filename: string; reason: FileRejection["reason"]; message?: string }> }>(`/api/invoices/inbox`, form);
      accepted.push(...r.accepted.map(toReceived));
      for (const x of r.rejected ?? []) rejected.push({ fileName: x.filename, reason: x.reason, ...(x.message && { message: x.message }) });
    }
    // Já na fila: a barra de leitura mostra-os logo, e vai-se acompanhando até estarem lidos.
    this.emit();
    this.poll();
    return { accepted, rejected };
  }

  async list(): Promise<ReceivedDocument[]> {
    const r = await apiGet<InboxDto>(`/api/invoices/inbox`);
    const docs = r.recent.map(toReceived);
    // Ao abrir a página com trabalho ainda no servidor (ex.: linhas por ler), acompanha-se também.
    if (docs.some(isStillWorking)) this.poll();
    return docs;
  }

  async retry(documentId: string): Promise<void> {
    await apiPost(`/api/invoices/inbox/${encodeURIComponent(documentId)}/retry`, {});
    this.emit();
    this.poll();
  }

  async cancel(documentId: string): Promise<void> {
    await apiDeleteNoContent(`/api/invoices/inbox/${encodeURIComponent(documentId)}`);
    this.emit();
  }

  async readWithAi(documentId: string): Promise<void> {
    await apiPost(`/api/invoices/inbox/${encodeURIComponent(documentId)}/read-with-ai`, {});
    this.emit();
    this.poll();
  }

  async startManualEntry(): Promise<string> {
    throw new Error("Lançar à mão ainda não está disponível no novo ecrã: use a página anterior de Faturas.");
  }

  /**
   * Enquanto houver trabalho no servidor, pergunta a cada 4 s. Recarrega as faturas quando os documentos
   * ficam lidos (já estão em «Por rever», pelo QR) e de novo quando chegam as linhas lidas em segundo plano.
   */
  private poll() {
    if (this.timer) return;
    let reading = Number.POSITIVE_INFINITY;
    let pendingLines = Number.POSITIVE_INFINITY;
    this.timer = setInterval(async () => {
      const docs = await this.list().catch(() => []);
      this.emit();
      const nowReading = docs.filter((d) => d.status === "received" || d.status === "reading").length;
      const nowPending = docs.filter((d) => d.status === "ready" && d.linesPending).length;
      if (nowReading < reading || nowPending < pendingLines) this.src.invalidate();
      reading = nowReading;
      pendingLines = nowPending;
      if (!docs.some(isStillWorking)) {
        clearInterval(this.timer!);
        this.timer = null;
      }
    }, 4000);
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    const off = this.src.subscribe(listener);
    return () => {
      this.listeners.delete(listener);
      off();
    };
  }
}

function toReceived(d: InboxDto["recent"][number]): ReceivedDocument {
  return {
    id: d.id,
    fileName: d.filename,
    channel: "upload",
    // Uma falha que ainda vai tentar sozinha conta como «a ler» para quem está a ver.
    status: d.status === "read_error" && d.retrying ? "reading" : d.status,
    attempts: d.attempts,
    invoiceId: d.invoiceId,
    errorMessage: d.message,
    autoConfirmed: d.autoConfirmed,
    receivedAt: d.receivedAt,
    readingSince: d.readingSince ?? null,
    nextAttemptAt: d.status === "read_error" && d.retrying ? (d.nextAttemptAt ?? null) : null,
    errorCode: d.errorCode ?? null,
    ...(d.linesPending && { linesPending: true }),
  };
}

// ── Configurações › Faturas (fase 2) ──

export class HttpLiveSettingsAdapter implements FinanceSettingsPort {
  async get(): Promise<FinanceSettings> {
    const [s, email] = await Promise.all([
      apiGet<{ autoConfirmWithQr: boolean }>(`/api/invoices/settings`),
      apiGet<{ address: { email: string } | null }>(`/api/invoices/email-intake`).catch(() => null),
    ]);
    return {
      // O envio ao Stock continua a decidir-se pela categoria (Stock › política de revisão), como hoje.
      sendInvoicesToStock: true,
      autoConfirmWithQr: s.autoConfirmWithQr,
      stockModuleActive: true,
      inboundEmailAddress: email?.address?.email ?? null,
      vatPeriodicity: "quarterly",
      branch: "restauracao",
      packages: { deliveryPlatforms: true, salesReconciliation: true, stock: true },
    };
  }
  async save(settings: FinanceSettings): Promise<FinanceSettings> {
    await apiPut(`/api/invoices/settings`, { autoConfirmWithQr: settings.autoConfirmWithQr });
    return this.get();
  }
}

// ── Sugestões do banco: confirmar concilia a sério ──

/**
 * «A pagar» do ecrã a sério com as recorrências (2026-12-06): as ocorrências vêm do servidor (lidas uma
 * vez e outra vez quando os dados mudam), mais os compromissos locais do protótipo. Se falhar, o
 * calendário continua só com as faturas.
 */
export class HttpLivePayablesAdapter extends HttpReadOnlyPayablesAdapter {
  private occurrences: Promise<Obligation[]> | null = null;
  private readonly today: () => string;
  private readonly live: HttpLiveFinanceSource;
  constructor(src: HttpLiveFinanceSource, today: () => string) {
    super(src);
    this.today = today;
    this.live = src;
    src.subscribe(() => {
      this.occurrences = null;
    });
  }
  override async listObligations(): Promise<Obligation[]> {
    this.occurrences ??= fetchRecurrenceObligations(this.today()).catch(() => []);
    return [...(await this.occurrences), ...(await super.listObligations())];
  }
  /**
   * Grava o pagamento no servidor (2026-12-06: antes só ficava no browser, «não gravado», e perdia-se ao
   * recarregar). Faturas: `PATCH /api/invoices/:id/paid` com o meio e o valor (parcial incluído).
   * Ocorrências de recorrência: `PATCH …/occurrences/:id/pay` (o servidor só regista pagas por inteiro).
   * O que o servidor não sabe fazer é recusado ANTES de gravar alguma coisa (tudo ou nada).
   */
  override async applyBatchPayment(plan: BatchPlan, payment: { method: PaymentMethod; date: string; mode: "single" | "each" }): Promise<void> {
    const problems: string[] = [];
    if (plan.credits.length > 0 || plan.lines.some((l) => l.compensatedCents > 0)) problems.push("Compensar com notas de crédito ainda não se grava aqui — registe o pagamento na ficha de cada fatura.");
    if (plan.lines.some((l) => l.kind === "commitment")) problems.push("Os compromissos ainda não se gravam no servidor.");
    if (plan.lines.some((l) => l.kind === "occurrence" && !l.settlesAll)) problems.push("Uma recorrência só se marca paga pelo valor todo.");
    if (problems.length) throw new PayablesValidationError(problems);
    try {
      for (const line of plan.lines) {
        if (line.kind === "invoice") {
          await apiPatch(`/api/invoices/${encodeURIComponent(line.sourceId)}/paid`, {
            paidAt: payment.date,
            channel: payment.method,
            ...(line.settlesAll ? {} : { amountCents: line.moneyCents }),
          });
        } else {
          await apiPatch(`/api/payable-recurrences/occurrences/${encodeURIComponent(line.sourceId)}/pay`, {
            paidAt: payment.date,
            paymentMethod: payment.method === "off_bank" ? "cash" : "transfer",
          });
        }
      }
    } finally {
      // O que já foi gravado aparece logo (mesmo que uma linha a meio falhe).
      this.live.invalidate();
    }
  }
}

export class HttpLiveBankSuggestionsAdapter extends HttpReadOnlyBankSuggestionsAdapter implements BankSuggestionsPort {
  private readonly live: HttpLiveFinanceSource;
  constructor(src: HttpLiveFinanceSource) {
    super(src);
    this.live = src;
  }
  override async confirm(invoiceId: string, s: BankPaymentSuggestion): Promise<void> {
    const inv = (await this.live.invoices()).find((i) => i.id === invoiceId);
    await apiPatchNoContent(`/api/bank-statements/movements/${encodeURIComponent(s.movementId)}/reconcile`, {
      entityLinks: [{ entityType: "invoice", entityId: invoiceId, allocatedAmountCents: s.amountCents, supplierId: inv?.supplier.id ?? null }],
    });
    this.live.invalidate();
  }
}

// ── Interruptor do novo ecrã (fase 4) ──

export class HttpScreenSwitchAdapter implements ScreenSwitchPort {
  async isNewScreenEnabled(): Promise<boolean> {
    return (await apiGet<{ newScreenEnabled?: boolean }>(`/api/invoices/settings`)).newScreenEnabled === true;
  }
  async setNewScreenEnabled(enabled: boolean): Promise<boolean> {
    return (await apiPut<{ newScreenEnabled?: boolean }>(`/api/invoices/settings`, { newScreenEnabled: enabled })).newScreenEnabled === true;
  }
}
