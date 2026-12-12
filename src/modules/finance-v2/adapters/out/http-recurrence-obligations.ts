import { apiGet } from "../../../../lib/api.ts";
import type { Obligation } from "../../domain/entities/obligation.ts";

/** O que o calendário/«A pagar» usa de `GET /api/payable-recurrences` e `/occurrences?period=`. */
export interface RecurrenceDto {
  id: string;
  name: string;
  supplierId: string | null;
  supplierName: string;
  costCenterCategoryId: string | null;
  type?: string;
  estimatedAmountCents?: number;
  dayOfMonth?: number;
  status?: "active" | "paused" | "closed";
  startDate?: string;
  endDate?: string | null;
  closedAt?: string | null;
  pausedAt?: string | null;
  requireInvoice?: boolean;
  employeeId?: string | null;
  paymentMethod?: string;
  paymentPeriodOffset?: 0 | -1;
  vatRate?: number | null;
  vatIncluded?: boolean | null;
  notes?: string | null;
}
export interface OccurrenceDto {
  id: string;
  recurrenceId: string;
  period: string;
  estimatedAmountCents?: number;
  realAmountCents: number | null;
  effectiveAmountCents: number;
  dueDate: string;
  status: "forecast" | "awaiting_invoice" | "invoice_linked" | "paid" | "cancelled";
  requireInvoice: boolean;
  invoiceId: string | null;
  paidAt: string | null;
  paymentMethod: string | null;
  paidAmountCents: number;
  createdAt: string;
  /** Paga sem a fatura que o contrato exige — «falta a fatura» (backend 2026-12-11). */
  missingInvoice?: boolean;
}

/** Meses pedidos: 6 para trás (atrasados) e 3 para a frente (o que vem aí). */
export const RECURRENCE_MONTHS_BACK = 6;
export const RECURRENCE_MONTHS_AHEAD = 3;

export function monthsAround(today: string, back = RECURRENCE_MONTHS_BACK, ahead = RECURRENCE_MONTHS_AHEAD): string[] {
  const y = +today.slice(0, 4);
  const m = +today.slice(5, 7) - 1;
  const out: string[] = [];
  for (let k = -back; k <= ahead; k++) {
    const d = new Date(Date.UTC(y, m + k, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

/**
 * Ocorrência de recorrência → obrigação de «A pagar» / calendário (2026-12-06: as recorrências não
 * apareciam no calendário — o ecrã a sério nunca as lia). Com fatura associada, quem conta é a fatura
 * (o domínio ignora-a); paga sem movimento do banco → pagamento manual (numerário = fora do banco).
 */
export function occurrenceToObligation(o: OccurrenceDto, rec: RecurrenceDto | undefined): Obligation {
  const bank = Math.max(0, o.invoiceId ? 0 : o.paidAmountCents);
  const paidByHand = o.status === "paid" && bank < o.effectiveAmountCents;
  return {
    id: o.id,
    origin: { kind: "occurrence", recurrenceName: rec?.name ?? "Recorrência", period: o.period, requiresInvoice: o.requireInvoice },
    supplierId: rec?.supplierId ?? null,
    payeeName: rec?.supplierName || rec?.name || "Recorrência",
    categoryId: rec?.costCenterCategoryId ?? null,
    dueDate: o.dueDate,
    amountCents: o.effectiveAmountCents,
    estimated: o.realAmountCents === null,
    invoiceId: o.invoiceId,
    bankMatchedCents: bank,
    manualPayment: paidByHand ? { method: o.paymentMethod === "cash" ? "off_bank" : "company_account", date: (o.paidAt ?? o.dueDate).slice(0, 10) } : null,
    cancelled: o.status === "cancelled",
    suggestedInvoiceIds: [],
    createdOn: o.createdAt.slice(0, 10),
  };
}

/** Lê as recorrências e as ocorrências dos meses à volta de hoje (um pedido por mês, em paralelo). */
export async function fetchRecurrenceObligations(today: string): Promise<Obligation[]> {
  const [recs, ...months] = await Promise.all([
    apiGet<RecurrenceDto[]>(`/api/payable-recurrences`),
    ...monthsAround(today).map((p) => apiGet<OccurrenceDto[]>(`/api/payable-recurrences/occurrences?period=${p}`).catch(() => [] as OccurrenceDto[])),
  ]);
  const byId = new Map(recs.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const out: Obligation[] = [];
  for (const o of months.flat()) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    out.push(occurrenceToObligation(o, byId.get(o.recurrenceId)));
  }
  return out;
}
