import { apiGet, apiPatch, apiPost, apiPostFormData } from "../../../../lib/api.ts";
import type { RecurrenceContract, RecurrenceDraft, RecurrenceEmployee, RecurrenceKind, RecurrenceOccurrence, RecurrencePaymentMethod } from "../../domain/entities/recurrence.ts";
import type { RecurrencesPort } from "../../domain/ports/out/recurrences.port.ts";
import type { HttpReadOnlyFinanceSource } from "./http-readonly-finance.adapters.ts";
import type { OccurrenceDto, RecurrenceDto } from "./http-recurrence-obligations.ts";

const KINDS = new Set<RecurrenceKind>(["fixed_contract", "variable_invoice", "recurring_service", "payroll", "bank_auto", "fiscal"]);
const METHODS = new Set<RecurrencePaymentMethod>(["transfer", "direct_debit", "check", "cash", "card", "mbway", "other"]);

export function toContract(r: RecurrenceDto): RecurrenceContract {
  return {
    id: r.id,
    name: r.name,
    supplierId: r.supplierId,
    payeeName: r.supplierName || r.name,
    categoryId: r.costCenterCategoryId,
    kind: KINDS.has(r.type as RecurrenceKind) ? (r.type as RecurrenceKind) : "recurring_service",
    estimatedCents: r.estimatedAmountCents ?? 0,
    dayOfMonth: r.dayOfMonth ?? 1,
    status: r.status ?? "active",
    startDate: r.startDate ?? "",
    endDate: r.closedAt ?? r.pausedAt ?? r.endDate ?? null,
    requiresInvoice: r.requireInvoice ?? false,
    plannedEndDate: r.endDate ?? null,
    employeeId: r.employeeId ?? null,
    paymentMethod: METHODS.has(r.paymentMethod as RecurrencePaymentMethod) ? (r.paymentMethod as RecurrencePaymentMethod) : "transfer",
    paymentPeriodOffset: r.paymentPeriodOffset === -1 ? -1 : 0,
    vat: r.vatRate == null ? { mode: "exempt" } : { mode: r.vatIncluded ? "included" : "excluded", rate: Number(r.vatRate) },
    notes: r.notes ?? null,
  };
}

export function toOccurrence(o: OccurrenceDto): RecurrenceOccurrence {
  return {
    id: o.id,
    recurrenceId: o.recurrenceId,
    period: o.period,
    dueDate: o.dueDate,
    estimatedCents: o.estimatedAmountCents ?? o.effectiveAmountCents,
    realCents: o.realAmountCents,
    status: o.status,
    invoiceId: o.invoiceId,
    paidAt: o.paidAt,
    missingInvoice: o.missingInvoice ?? false,
  };
}

/** Recorrências do servidor (`/api/payable-recurrences`). Associar uma fatura relê tudo (faturas, calendário). */
export class HttpRecurrencesAdapter implements RecurrencesPort {
  private readonly src: HttpReadOnlyFinanceSource;
  constructor(src: HttpReadOnlyFinanceSource) {
    this.src = src;
  }
  async listContracts(): Promise<RecurrenceContract[]> {
    return (await apiGet<RecurrenceDto[]>(`/api/payable-recurrences`)).map(toContract);
  }
  async listOccurrences(period: string): Promise<RecurrenceOccurrence[]> {
    return (await apiGet<OccurrenceDto[]>(`/api/payable-recurrences/occurrences?period=${encodeURIComponent(period)}`)).map(toOccurrence);
  }
  linkedInvoiceIds(): Promise<string[]> {
    return apiGet<string[]>(`/api/payable-recurrences/occurrences/linked-invoice-ids`);
  }
  async linkInvoice(occurrenceId: string, invoiceId: string): Promise<void> {
    await apiPatch(`/api/payable-recurrences/occurrences/${encodeURIComponent(occurrenceId)}/link-invoice`, { invoiceId });
    this.src.invalidate();
  }
  subscribe(listener: () => void): () => void {
    return this.src.subscribe(listener);
  }

  /** O grupo da categoria (o servidor guarda os dois, como a página anterior). */
  private async groupOf(categoryId: string | null): Promise<string | null> {
    if (!categoryId) return null;
    return (await this.src.catalog()).subcategories.find((s) => s.id === categoryId)?.groupId ?? null;
  }
  private async fields(d: RecurrenceDraft) {
    return {
      name: d.name,
      supplierId: d.employeeId ? null : d.supplierId,
      supplierName: d.payeeName,
      employeeId: d.employeeId,
      costCenterId: await this.groupOf(d.categoryId),
      costCenterCategoryId: d.categoryId,
      estimatedAmountCents: d.estimatedCents,
      dayOfMonth: d.dayOfMonth,
      endDate: d.endDate,
      paymentMethod: d.paymentMethod,
      requireInvoice: d.requiresInvoice,
      paymentPeriodOffset: d.paymentPeriodOffset,
      notes: d.notes || null,
    };
  }
  private static vat(d: RecurrenceDraft) {
    return d.vat.mode === "exempt" ? { vatRate: null, vatIncluded: null } : { vatRate: d.vat.rate, vatIncluded: d.vat.mode === "included" };
  }

  async create(d: RecurrenceDraft): Promise<string> {
    const created = await apiPost<{ id: string }>(`/api/payable-recurrences`, { ...(await this.fields(d)), type: d.kind, frequency: "monthly", startDate: d.startDate });
    // A criação do servidor não recebe o IVA: grava-se a seguir (como na edição).
    if (d.vat.mode !== "exempt") await apiPatch(`/api/payable-recurrences/${encodeURIComponent(created.id)}`, HttpRecurrencesAdapter.vat(d));
    this.src.invalidate();
    return created.id;
  }
  async update(id: string, d: RecurrenceDraft): Promise<void> {
    await apiPatch(`/api/payable-recurrences/${encodeURIComponent(id)}`, { ...(await this.fields(d)), ...HttpRecurrencesAdapter.vat(d) });
    this.src.invalidate();
  }
  async changeStatus(id: string, action: "pause" | "resume" | "close", closedAt?: string): Promise<void> {
    await apiPatch(`/api/payable-recurrences/${encodeURIComponent(id)}/${action}`, action === "close" ? { closedAt } : {});
    this.src.invalidate();
  }
  async uploadDocument(id: string, file: File): Promise<void> {
    const form = new FormData();
    form.append("file", file);
    await apiPostFormData(`/api/payable-recurrences/${encodeURIComponent(id)}/document`, form);
    this.src.invalidate();
  }
  async listContractOccurrences(id: string): Promise<RecurrenceOccurrence[]> {
    return (await apiGet<OccurrenceDto[]>(`/api/payable-recurrences/${encodeURIComponent(id)}/occurrences`)).map(toOccurrence);
  }
  async listEmployees(): Promise<RecurrenceEmployee[]> {
    const list = await apiGet<Array<{ id: string; fullName: string; status: "active" | "inactive" }>>(`/api/payable-recurrences/employees`);
    return list.map((e) => ({ id: e.id, name: e.fullName, active: e.status === "active" }));
  }
}
