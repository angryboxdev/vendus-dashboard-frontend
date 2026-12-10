import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "./entities/invoice.ts";
import { batchExclusion, categoryBreakdown, supplierHasSingleCategory } from "./services/batch-confirm.ts";

// Dados fictícios.
const line = (totalCents: number, categoryId: string | null, description = "Artigo") => ({ id: `l-${description}-${totalCents}`, description, quantity: 1, unitCents: totalCents, vatRate: 23, totalCents, categoryId });
const invoice = (over: Partial<FinanceInvoice> = {}): FinanceInvoice => ({
  id: "inv-1", entryNumber: 1, documentType: "invoice", reviewStatus: "to_review",
  supplier: { id: "sup-1", name: "Distribuidora Exemplo", nif: "500000000" },
  number: "FT A/1", issueDate: "2026-11-20", dueDate: "2026-12-20", totalCents: 12_300, vatCents: 2_300,
  categoryId: "cat-ing", categoryFromHistory: true, lines: [line(10_000, "cat-ing"), line(2_300, "cat-beb", "Água")], readSource: "qr_at", lowConfidenceFields: [],
  documentName: "fatura.pdf", documentUrl: null, sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
  origin: { channel: "upload", at: "2026-11-20T10:00:00Z", by: null, emailFrom: null }, bankMovements: [], history: [], qrVat: null,
  ...over,
});
const ctx = (all: FinanceInvoice[] = [], pending: string[] = []) => ({ all, pendingLines: new Set(pending) });

describe("«Confirmar as prontas» — quem entra no lote (2026-12-06)", () => {
  it("QR da AT, fornecedor conhecido, linhas todas classificadas e sem avisos → entra", () => {
    expect(batchExclusion(invoice(), ctx())).toBeNull();
  });

  it("a categoria geral NÃO chega: uma linha sem categoria fica de fora (Makro mista, Nº 158)", () => {
    expect(batchExclusion(invoice({ lines: [line(10_000, "cat-ing"), line(2_300, null, "Água")] }), ctx())).toBe("lines_uncategorized");
  });

  it("entra: lida pelo modelo do fornecedor (sem IA, ao cêntimo) — 2026-12-10", () => {
    expect(batchExclusion(invoice({ readSource: "layout" }), ctx())).toBeNull();
  });

  it("fica de fora: lida pela IA, fornecedor novo, com aviso, linhas a ler, já confirmada", () => {
    expect(batchExclusion(invoice({ readSource: "ai" }), ctx())).toBe("not_qr");
    expect(batchExclusion(invoice({ readSource: "unknown" }), ctx())).toBe("not_qr");
    expect(batchExclusion(invoice({ supplier: { id: null, name: "Nova", nif: "509999999" } }), ctx())).toBe("new_supplier");
    expect(batchExclusion(invoice({ lowConfidenceFields: ["dueDate"] }), ctx())).toBe("issues");
    expect(batchExclusion(invoice({ possibleDuplicateOf: "x" }), ctx())).toBe("issues");
    expect(batchExclusion(invoice(), ctx([], ["inv-1"]))).toBe("lines_pending");
    expect(batchExclusion(invoice({ reviewStatus: "confirmed" }), ctx())).toBe("not_to_review");
  });

  it("nota de crédito (total negativo, linhas positivas) entra", () => {
    expect(batchExclusion(invoice({ documentType: "credit_note", totalCents: -695, vatCents: -130, lines: [line(695, "cat-ing")] }), ctx())).toBeNull();
  });

  it("sem linhas: precisa da categoria da fatura", () => {
    expect(batchExclusion(invoice({ lines: [] }), ctx())).toBeNull();
    expect(batchExclusion(invoice({ lines: [], categoryId: null }), ctx())).not.toBeNull();
  });

  it("só as bases do QR: só para fornecedor com ≥3 confirmadas, todas da mesma categoria", () => {
    const qrOnly = invoice({ lines: [line(12_300, "cat-ing", "Base 23% (QR fiscal)")] });
    const confirmed = (id: string, cat: string) => invoice({ id, reviewStatus: "confirmed", lines: [line(100, cat)] });
    const single = [confirmed("c1", "cat-ing"), confirmed("c2", "cat-ing"), confirmed("c3", "cat-ing")];
    expect(supplierHasSingleCategory("sup-1", single)).toBe(true);
    expect(batchExclusion(qrOnly, ctx(single))).toBeNull();
    expect(batchExclusion(qrOnly, ctx([...single, confirmed("c4", "cat-beb")]))).toBe("lines_not_read");
    expect(batchExclusion(qrOnly, ctx(single.slice(0, 2)))).toBe("lines_not_read");
  });

  it("repartição por categoria, a maior primeiro", () => {
    expect(categoryBreakdown(invoice())).toEqual([{ categoryId: "cat-ing", cents: 10_000 }, { categoryId: "cat-beb", cents: 2_300 }]);
  });
});
