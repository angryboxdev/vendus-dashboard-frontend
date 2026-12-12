import { describe, expect, it } from "vitest";
import type { RecurrenceContract, RecurrenceOccurrence } from "./entities/recurrence.ts";
import { estimateSuggestion, groupSalaries, recurrenceAlerts } from "./services/recurrence-insights.ts";
import type { RecurrenceMonthRow } from "./services/recurrence-month.ts";

// Dados fictícios.
const contract = (o: Partial<RecurrenceContract> = {}): RecurrenceContract => ({
  id: "rec-1", name: "Eletricidade", supplierId: "sup-1", payeeName: "Energia Exemplo", categoryId: null, kind: "variable_invoice",
  estimatedCents: 60_000, dayOfMonth: 10, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true, ...o,
});
const occ = (period: string, realCents: number | null, o: Partial<RecurrenceOccurrence> = {}): RecurrenceOccurrence => ({
  id: `o-${period}`, recurrenceId: "rec-1", period, dueDate: `${period}-10`, estimatedCents: 60_000, realCents, status: realCents === null ? "awaiting_invoice" : "paid", invoiceId: null, paidAt: null, ...o,
});
const row = (o: RecurrenceOccurrence, c: RecurrenceContract | null, overdue = false): RecurrenceMonthRow => ({ occurrence: o, contract: c, payeeName: c?.payeeName ?? "", amountCents: o.realCents ?? o.estimatedCents, overdue, suggestion: null, candidates: [] });

describe("Recorrências — fase 3 (2026-12-06)", () => {
  it("ajustar o previsto: 3 meses com valor real, todos ≥10 % no mesmo sentido → a média, ao euro", () => {
    const s = estimateSuggestion(contract(), [occ("2026-09", 68_950), occ("2026-10", 69_000), occ("2026-11", 70_020), occ("2026-12", null)]);
    expect(s).toMatchObject({ suggestedCents: 69_300, currentCents: 60_000, months: ["2026-09", "2026-10", "2026-11"] });
    expect(s!.deviation).toBeCloseTo(0.155, 2);
    expect(estimateSuggestion(contract(), [occ("2026-09", 50_000), occ("2026-10", 52_000), occ("2026-11", 51_000)])).toMatchObject({ suggestedCents: 51_000 });
  });

  it("sem tendência não sugere: um mês fora, menos de 3 meses, pausada, anulados não contam", () => {
    expect(estimateSuggestion(contract(), [occ("2026-09", 69_000), occ("2026-10", 61_000), occ("2026-11", 70_000)])).toBeNull();
    expect(estimateSuggestion(contract(), [occ("2026-10", 69_000), occ("2026-11", 70_000)])).toBeNull();
    expect(estimateSuggestion(contract({ status: "paused" }), [occ("2026-09", 69_000), occ("2026-10", 69_000), occ("2026-11", 69_000)])).toBeNull();
    expect(estimateSuggestion(contract(), [occ("2026-09", 69_000), occ("2026-10", 69_000), occ("2026-11", 69_000, { status: "cancelled" })])).toBeNull();
  });

  it("avisos: aguarda fatura há N dias (só vencidas) e termina nos próximos 30 dias (só ativas)", () => {
    const late = row(occ("2026-11", null, { dueDate: "2026-11-10" }), contract());
    const notYet = row(occ("2026-12", null, { id: "o-x", dueDate: "2026-12-10" }), contract());
    const linked = row(occ("2026-11", null, { id: "o-l", dueDate: "2026-11-01", invoiceId: "inv-1", status: "invoice_linked" }), contract());
    const contracts = [
      contract({ id: "c-end", name: "Contabilidade", plannedEndDate: "2026-12-31" }),
      contract({ id: "c-far", plannedEndDate: "2027-03-01" }),
      contract({ id: "c-paused", status: "paused", plannedEndDate: "2026-12-20" }),
      contract({ id: "c-past", plannedEndDate: "2026-11-30" }),
    ];
    expect(recurrenceAlerts([late, notYet, linked], contracts, "2026-12-04")).toEqual([
      { kind: "awaiting_invoice", occurrenceId: "o-2026-11", contractId: "rec-1", name: "Eletricidade", days: 24 },
      { kind: "ending", contractId: "c-end", name: "Contabilidade", days: 27, endDate: "2026-12-31" },
    ]);
  });

  it("paga sem a fatura que o contrato exige → aviso «falta a fatura»; com a fatura já associada, nada", () => {
    const paidNoInvoice = row(occ("2026-11", 61_000, { paidAt: "2026-11-10", missingInvoice: true }), contract());
    const paidWithInvoice = row(occ("2026-10", 61_000, { id: "o-10", paidAt: "2026-10-10", invoiceId: "inv-1" }), contract());
    expect(recurrenceAlerts([paidNoInvoice, paidWithInvoice], [], "2026-12-04")).toEqual([
      { kind: "awaiting_invoice", occurrenceId: "o-2026-11", contractId: "rec-1", name: "Eletricidade", days: 24, paid: true },
    ]);
  });

  it("salários agrupados: dois ou mais numa linha (no lugar do primeiro); um só fica como está", () => {
    const ana = contract({ id: "s1", kind: "payroll", payeeName: "Ana" });
    const bruno = contract({ id: "s2", kind: "fixed_contract", employeeId: "e2", payeeName: "Bruno" });
    const renda = contract({ id: "r", kind: "fixed_contract" });
    const rows = [
      row(occ("2026-12", null, { id: "a", recurrenceId: "r", dueDate: "2026-12-01" }), renda),
      row(occ("2026-12", 95_000, { id: "b", recurrenceId: "s1", dueDate: "2026-12-05" }), ana),
      row(occ("2026-12", null, { id: "c", recurrenceId: "s2", dueDate: "2026-12-05" }), bruno, true),
    ];
    const items = groupSalaries(rows);
    expect(items.map((i) => i.type)).toEqual(["row", "salaries"]);
    expect(items[1]).toMatchObject({ type: "salaries", paid: 1, overdue: 1, totalCents: 155_000, dueDate: "2026-12-05" });
    expect(groupSalaries(rows.slice(0, 2)).map((i) => i.type)).toEqual(["row", "row"]);
  });
});
