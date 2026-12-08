import { describe, expect, it } from "vitest";
import { toFinanceInvoice } from "./http-readonly-finance.adapters.ts";

// Dados fictícios no formato da API do backend.
const dto = (over: Record<string, unknown> = {}) => ({
  id: "i1", supplierId: "s1", supplierName: "Fornecedor Exemplo", supplierNifSnapshot: "500000000",
  invoiceNumber: "FT 1/1", invoiceDate: "2026-11-10", dueDate: "2026-12-10", paidAt: null,
  totalVat: 2_300, totalWithVat: 12_300, documentType: "invoice" as const, status: "pending",
  attachmentUrl: "https://storage.exemplo/fatura%201.pdf", source: "pdf_import" as const, aiConfidence: null,
  costCenterCategoryId: "c1", reconciliationStatus: "none" as const, paymentMethod: null,
  stockReviewOverride: "auto", createdAt: "2026-11-10T09:00:00Z", updatedAt: "2026-11-10T09:00:00Z",
  ...over,
});

describe("Dados reais → fatura do protótipo", () => {
  it("por pagar, sem banco", () => {
    const f = toFinanceInvoice(dto(), [], 12_300, new Map());
    expect(f).toMatchObject({ reviewStatus: "confirmed", bankMatchedCents: 0, manualPayment: null, documentName: "fatura 1.pdf", readSource: "unknown" });
    expect(f.origin.channel).toBe("upload");
  });

  it("conciliada em parte: o valor do banco é o total menos o que falta", () => {
    expect(toFinanceInvoice(dto({ reconciliationStatus: "partially_reconciled" }), [], 4_300, new Map()).bankMatchedCents).toBe(8_000);
  });

  it("paga sem banco → pagamento registado (numerário = fora do banco)", () => {
    const f = toFinanceInvoice(dto({ status: "paid", paidAt: "2026-11-15", paymentMethod: "Numerário" }), [], 12_300, new Map());
    expect(f.manualPayment).toEqual({ method: "off_bank", date: "2026-11-15" });
  });

  it("rascunho → por rever; email → origem com remetente", () => {
    const f = toFinanceInvoice(dto({ status: "draft_ai", intakeSource: "email" }), [], undefined, new Map([["i1", "faturas@exemplo.pt"]]));
    expect(f.reviewStatus).toBe("to_review");
    expect(f.origin).toMatchObject({ channel: "email", emailFrom: "faturas@exemplo.pt" });
  });
});
