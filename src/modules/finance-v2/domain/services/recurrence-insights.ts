import type { RecurrenceContract, RecurrenceOccurrence } from "../entities/recurrence.ts";
import type { RecurrenceMonthRow } from "./recurrence-month.ts";

/**
 * Recorrências — fase 3 (2026-12-06): ajustar o previsto, avisos e salários agrupados. Funções puras.
 */

const DAY = 86_400_000;
const toUtc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY);

/** Quantos meses com valor real se olham e o desvio mínimo (todos no mesmo sentido). */
export const ESTIMATE_MONTHS = 3;
export const ESTIMATE_MIN_DEVIATION = 0.1;

export interface EstimateSuggestion {
  contract: RecurrenceContract;
  contractId: string;
  name: string;
  currentCents: number;
  suggestedCents: number;
  /** Desvio médio face ao previsto (0,15 = +15 %). */
  deviation: number;
  months: string[];
}

/**
 * «A energia tem vindo 15 % acima nos últimos 3 meses — passar o previsto para 210 €?» Só com os
 * últimos 3 meses com valor real (fatura), TODOS a desviar ≥10 % no mesmo sentido. Sugere a média,
 * arredondada ao euro. Um mês fora da tendência = nada (não é tendência).
 */
export function estimateSuggestion(contract: RecurrenceContract, history: readonly RecurrenceOccurrence[]): EstimateSuggestion | null {
  if (contract.status !== "active" || contract.estimatedCents <= 0) return null;
  const real = history
    .filter((o) => o.recurrenceId === contract.id && o.status !== "cancelled" && o.realCents !== null && o.realCents > 0)
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, ESTIMATE_MONTHS);
  if (real.length < ESTIMATE_MONTHS) return null;
  const devs = real.map((o) => (o.realCents! - contract.estimatedCents) / contract.estimatedCents);
  const allUp = devs.every((d) => d >= ESTIMATE_MIN_DEVIATION);
  const allDown = devs.every((d) => d <= -ESTIMATE_MIN_DEVIATION);
  if (!allUp && !allDown) return null;
  const avg = real.reduce((s, o) => s + o.realCents!, 0) / real.length;
  const suggestedCents = Math.round(avg / 100) * 100;
  if (suggestedCents === contract.estimatedCents) return null;
  return {
    contract,
    contractId: contract.id,
    name: contract.name,
    currentCents: contract.estimatedCents,
    suggestedCents,
    deviation: devs.reduce((s, d) => s + d, 0) / devs.length,
    months: real.map((o) => o.period).sort(),
  };
}

export type RecurrenceAlert =
  | { kind: "awaiting_invoice"; occurrenceId: string; contractId: string; name: string; days: number; paid?: boolean }
  | { kind: "ending"; contractId: string; name: string; days: number; endDate: string };

/** Até quantos dias antes do fim se avisa. */
export const ENDING_NOTICE_DAYS = 30;

/**
 * Avisos do mês: pagamentos que venceram à espera da fatura («aguarda fatura há 10 dias») e contratos
 * ativos que terminam nos próximos 30 dias («termina em 12 dias» — renovar ou deixar acabar).
 * Os mais antigos/urgentes primeiro.
 */
export function recurrenceAlerts(rows: readonly RecurrenceMonthRow[], contracts: readonly RecurrenceContract[], today: string): RecurrenceAlert[] {
  const awaiting = rows
    // À espera da fatura, ou já paga sem ela («falta a fatura» — débito direto antes de a fatura chegar).
    .filter((r) => (r.occurrence.status === "awaiting_invoice" || r.occurrence.missingInvoice) && !r.occurrence.invoiceId && r.occurrence.dueDate < today)
    .map((r): RecurrenceAlert => ({ kind: "awaiting_invoice", occurrenceId: r.occurrence.id, contractId: r.occurrence.recurrenceId, name: r.contract?.name ?? r.payeeName, days: daysBetween(r.occurrence.dueDate, today), ...(r.occurrence.missingInvoice && { paid: true }) }))
    .sort((a, b) => b.days - a.days);
  const ending = contracts
    .filter((c) => c.status === "active" && c.plannedEndDate && c.plannedEndDate >= today && daysBetween(today, c.plannedEndDate) <= ENDING_NOTICE_DAYS)
    .map((c): RecurrenceAlert => ({ kind: "ending", contractId: c.id, name: c.name, days: daysBetween(today, c.plannedEndDate!), endDate: c.plannedEndDate! }))
    .sort((a, b) => a.days - b.days);
  return [...awaiting, ...ending];
}

/** Salário: tipo «Pessoal» ou com colaborador (os antigos são «Contrato fixo» com colaborador). */
export const isSalaryContract = (c: RecurrenceContract | null) => !!c && (c.kind === "payroll" || !!c.employeeId);

export type MonthItem =
  | { type: "row"; row: RecurrenceMonthRow }
  | { type: "salaries"; rows: RecurrenceMonthRow[]; totalCents: number; paid: number; overdue: number; dueDate: string };

/**
 * Os salários do mês numa só linha («Salários (4) · 4 800 €»), que abre os quatro — a lista fica curta.
 * Só com dois ou mais; a linha fica no lugar do primeiro salário (pela ordem do dia).
 */
export function groupSalaries(rows: readonly RecurrenceMonthRow[]): MonthItem[] {
  const salaries = rows.filter((r) => isSalaryContract(r.contract) && r.occurrence.status !== "cancelled");
  if (salaries.length < 2) return rows.map((row) => ({ type: "row", row }));
  const set = new Set(salaries);
  const out: MonthItem[] = [];
  let placed = false;
  for (const row of rows) {
    if (!set.has(row)) {
      out.push({ type: "row", row });
      continue;
    }
    if (placed) continue;
    placed = true;
    out.push({
      type: "salaries",
      rows: salaries,
      totalCents: salaries.reduce((s, r) => s + r.amountCents, 0),
      paid: salaries.filter((r) => r.occurrence.status === "paid").length,
      overdue: salaries.filter((r) => r.overdue).length,
      dueDate: salaries[0]!.occurrence.dueDate,
    });
  }
  return out;
}
