import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "./entities/invoice.ts";
import type { RecurrenceContract, RecurrenceOccurrence } from "./entities/recurrence.ts";
import { buildRecurrenceMonth, invoiceCandidates, shiftMonth, suggestInvoice } from "./services/recurrence-month.ts";

// Dados fictícios.
const contract = (o: Partial<RecurrenceContract> = {}): RecurrenceContract => ({
  id: "rec-1", name: "Eletricidade", supplierId: "sup-1", payeeName: "Energia Exemplo", categoryId: "cat-1", kind: "variable_invoice",
  estimatedCents: 60_000, dayOfMonth: 10, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true, ...o,
});
const occ = (o: Partial<RecurrenceOccurrence> = {}): RecurrenceOccurrence => ({
  id: "occ-1", recurrenceId: "rec-1", period: "2026-12", dueDate: "2026-12-10", estimatedCents: 60_000, realCents: null,
  status: "awaiting_invoice", invoiceId: null, paidAt: null, ...o,
});
const invoice = (o: Partial<FinanceInvoice> = {}): FinanceInvoice => ({
  id: "inv-1", entryNumber: 1, documentType: "invoice", reviewStatus: "confirmed",
  supplier: { id: "sup-1", name: "Energia Exemplo", nif: "500000000" }, number: "FT 1", issueDate: "2026-12-02", dueDate: "2026-12-10",
  totalCents: 63_000, vatCents: 0, categoryId: "cat-1", categoryFromHistory: false, lines: [], readSource: "qr_at", lowConfidenceFields: [],
  documentName: "f.pdf", documentUrl: null, sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
  origin: { channel: "email", at: "2026-12-02T10:00:00Z", by: null, emailFrom: null }, bankMovements: [], history: [], qrVat: null, ...o,
});
const none = new Set<string>();

describe("Recorrências — «Este mês» (2026-12-06)", () => {
  it("sugere a fatura confirmada do mesmo fornecedor, perto do vencimento e do valor previsto", () => {
    expect(suggestInvoice(occ(), contract(), [invoice()], none)?.id).toBe("inv-1");
  });

  it("não sugere: outro fornecedor, rascunho, nota de crédito, já associada, longe no tempo ou no valor, ocorrência paga", () => {
    expect(suggestInvoice(occ(), contract(), [invoice({ supplier: { id: "sup-2", name: "X", nif: null } })], none)).toBeNull();
    expect(suggestInvoice(occ(), contract(), [invoice({ reviewStatus: "to_review" })], none)).toBeNull();
    expect(suggestInvoice(occ(), contract(), [invoice({ documentType: "credit_note" })], none)).toBeNull();
    expect(suggestInvoice(occ(), contract(), [invoice()], new Set(["inv-1"]))).toBeNull();
    expect(suggestInvoice(occ(), contract(), [invoice({ issueDate: "2026-09-01" })], none)).toBeNull();
    expect(suggestInvoice(occ(), contract(), [invoice({ totalCents: 150_000 })], none)).toBeNull();
    expect(suggestInvoice(occ({ status: "paid" }), contract(), [invoice()], none)).toBeNull();
    expect(suggestInvoice(occ(), contract({ supplierId: null }), [invoice()], none)).toBeNull();
  });

  it("várias candidatas: a de valor mais próximo; empatadas, nenhuma (o utilizador decide)", () => {
    expect(suggestInvoice(occ(), contract(), [invoice({ id: "a", totalCents: 70_000 }), invoice({ id: "b", totalCents: 61_000 })], none)?.id).toBe("b");
    expect(suggestInvoice(occ(), contract(), [invoice({ id: "a", totalCents: 62_000 }), invoice({ id: "b", totalCents: 58_000 })], none)).toBeNull();
  });

  it("o mês: por dia, progresso (sem anuladas), atrasadas, e a mesma fatura nunca sugerida duas vezes", () => {
    const month = buildRecurrenceMonth(
      "2026-12",
      [contract(), contract({ id: "rec-2", name: "Eletricidade cozinha" })],
      [
        occ({ id: "o-late", dueDate: "2026-12-03" }),
        occ({ id: "o-twin", recurrenceId: "rec-2", dueDate: "2026-12-10" }),
        occ({ id: "o-paid", recurrenceId: "rec-2", dueDate: "2026-12-01", status: "paid", realCents: 59_000 }),
        occ({ id: "o-off", dueDate: "2026-12-20", status: "cancelled" }),
        occ({ id: "o-nov", period: "2026-11" }),
      ],
      [invoice()],
      [],
      "2026-12-06",
    );
    expect(month.rows.map((r) => r.occurrence.id)).toEqual(["o-paid", "o-late", "o-twin", "o-off"]);
    expect(month.rows.find((r) => r.occurrence.id === "o-late")!.overdue).toBe(true);
    expect(month.rows.filter((r) => r.suggestion).map((r) => r.occurrence.id)).toEqual(["o-late"]);
    expect(month.progress).toEqual({ paid: 1, total: 3, paidCents: 59_000, totalCents: 179_000 });
  });

  it("mudar de mês atravessa o ano", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("Recorrências — «Fatura»: escolher à mão, de qualquer mês (2026-12-11)", () => {
  const renda = contract({ name: "Renda", payeeName: "Senhorio Exemplo", kind: "fixed_contract", estimatedCents: 293_399, requiresInvoice: false });
  const dec = occ({ estimatedCents: 293_399, status: "forecast" });

  it("renda paga fora do prazo: mostra as faturas do fornecedor de meses anteriores, mais antigas primeiro", () => {
    const aug = invoice({ id: "aug", number: "FT 656", issueDate: "2026-08-01", totalCents: 293_399 });
    const oct = invoice({ id: "oct", number: "FT 815", issueDate: "2026-10-01", totalCents: 293_399 });
    expect(suggestInvoice(dec, renda, [oct, aug], none)).toBeNull(); // fora da janela da sugestão
    expect(invoiceCandidates(dec, renda, [oct, aug], none).map((i) => i.id)).toEqual(["aug", "oct"]);
  });

  it("fora: já associadas, notas de crédito, por rever, de outro fornecedor; e nenhuma para ocorrências pagas ou com fatura", () => {
    const list = [
      invoice({ id: "linked" }),
      invoice({ id: "nc", documentType: "credit_note" }),
      invoice({ id: "draft", reviewStatus: "to_review" }),
      invoice({ id: "other", supplier: { id: "sup-2", name: "Outro", nif: null } }),
      invoice({ id: "ok" }),
    ];
    expect(invoiceCandidates(dec, renda, list, new Set(["linked"])).map((i) => i.id)).toEqual(["ok"]);
    expect(invoiceCandidates(occ({ status: "paid" }), renda, list, none)).toEqual([]);
    expect(invoiceCandidates(occ({ invoiceId: "x", status: "invoice_linked" }), renda, list, none)).toEqual([]);
    expect(invoiceCandidates(dec, contract({ supplierId: null }), list, none)).toEqual([]);
  });
});
