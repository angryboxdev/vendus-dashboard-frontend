import { apiGet, apiPatch } from "../../../../lib/api.ts";
import type { RecurrenceContract, RecurrenceKind, RecurrenceOccurrence } from "../../domain/entities/recurrence.ts";
import type { RecurrencesPort } from "../../domain/ports/out/recurrences.port.ts";
import type { HttpReadOnlyFinanceSource } from "./http-readonly-finance.adapters.ts";
import type { OccurrenceDto, RecurrenceDto } from "./http-recurrence-obligations.ts";

const KINDS = new Set<RecurrenceKind>(["fixed_contract", "variable_invoice", "recurring_service", "payroll", "bank_auto", "fiscal"]);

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
}
