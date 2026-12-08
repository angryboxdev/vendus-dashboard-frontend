import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "../entities/invoice.ts";
import { defaultDir, periodDate, sortInvoices } from "./invoice-list.ts";

const inv = (id: string, o: { supplier: string; number: string; issue: string; due: string | null; total: number; launched: string }): { invoice: FinanceInvoice } => ({
  invoice: { id, supplier: { id: null, name: o.supplier, nif: null }, number: o.number, issueDate: o.issue, dueDate: o.due, totalCents: o.total, origin: { channel: "upload", at: o.launched, by: null, emailFrom: null } } as FinanceInvoice,
});

const rows = [
  inv("a", { supplier: "Águas do Concelho", number: "FT 10", issue: "2026-11-01", due: "2026-11-20", total: 12_000, launched: "2026-11-02T09:00:00Z" }),
  inv("b", { supplier: "mercado Urbano", number: "FT 9", issue: "2026-10-01", due: null, total: 293_399, launched: "2026-12-04T23:38:21Z" }),
  inv("c", { supplier: "Energia", number: "FT 100", issue: "2026-12-01", due: "2026-12-15", total: 5_000, launched: "2026-12-01T10:00:00Z" }),
];
const ids = (r: ReturnType<typeof sortInvoices<{ invoice: FinanceInvoice }>>) => r.map((x) => x.invoice.id);

describe("Ordenar a lista de faturas", () => {
  it("lançamento: o último importado primeiro (mesmo sendo uma fatura antiga); o número manda quando existe", () => {
    expect(ids(sortInvoices(rows, "launched", "desc"))).toEqual(["b", "c", "a"]);
    const numbered = rows.map((r, k) => ({ invoice: { ...r.invoice, entryNumber: [7, 3, 12][k] } }));
    expect(ids(sortInvoices(numbered, "launched", "desc"))).toEqual(["c", "a", "b"]);
  });
  it("fornecedor A→Z sem ligar a maiúsculas nem acentos; número com ordem natural", () => {
    expect(ids(sortInvoices(rows, "supplier", "asc"))).toEqual(["a", "c", "b"]);
    expect(ids(sortInvoices(rows, "number", "asc"))).toEqual(["b", "a", "c"]);
  });
  it("valor e vencimento; sem vencimento fica sempre no fim", () => {
    expect(ids(sortInvoices(rows, "total", "desc"))).toEqual(["b", "a", "c"]);
    expect(ids(sortInvoices(rows, "dueDate", "asc"))).toEqual(["a", "c", "b"]);
    expect(ids(sortInvoices(rows, "dueDate", "desc"))).toEqual(["c", "a", "b"]);
  });
  it("período pela data da fatura ou pela data de lançamento; direções por defeito", () => {
    expect(periodDate(rows[1]!.invoice, "issue")).toBe("2026-10-01");
    expect(periodDate(rows[1]!.invoice, "launched")).toBe("2026-12-04");
    expect([defaultDir("supplier"), defaultDir("launched"), defaultDir("total")]).toEqual(["asc", "desc", "desc"]);
  });
});
