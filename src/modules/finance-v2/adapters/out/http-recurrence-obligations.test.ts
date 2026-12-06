import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPatch: vi.fn(), apiPut: vi.fn(), apiPatchNoContent: vi.fn(), apiDeleteNoContent: vi.fn(), apiPostFormData: vi.fn() }));
vi.mock("../../../../lib/api.ts", () => ({ ...api, ApiError: class extends Error {} }));

import { monthsAround, occurrenceToObligation, type OccurrenceDto } from "./http-recurrence-obligations.ts";
import { HttpLiveFinanceSource, HttpLivePayablesAdapter } from "./http-live-finance.adapters.ts";
import { HttpRecurrencesAdapter } from "./http-recurrences.adapter.ts";
import { PayablesValidationError } from "../../domain/entities/obligation.ts";
import type { BatchPlan } from "../../domain/services/batch-payment.ts";

// Dados fictícios.
const occ = (o: Partial<OccurrenceDto> = {}): OccurrenceDto => ({
  id: "occ-1", recurrenceId: "rec-1", period: "2026-12", realAmountCents: null, effectiveAmountCents: 120_000, dueDate: "2026-12-08",
  status: "forecast", requireInvoice: true, invoiceId: null, paidAt: null, paymentMethod: null, paidAmountCents: 0, createdAt: "2026-11-01T10:00:00Z", ...o,
});
const rec = { id: "rec-1", name: "Renda", supplierId: "sup-1", supplierName: "Imobiliária Exemplo", costCenterCategoryId: "cat-renda" };

beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

describe("Recorrências no calendário (2026-12-06)", () => {
  it("meses pedidos: 6 para trás e 3 para a frente, a atravessar o ano", () => {
    expect(monthsAround("2026-02-15")).toEqual(["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]);
  });

  it("ocorrência → obrigação: nome do fornecedor, previsto sem valor real, paga à mão, anulada, com fatura", () => {
    expect(occurrenceToObligation(occ(), rec)).toMatchObject({ payeeName: "Imobiliária Exemplo", estimated: true, amountCents: 120_000, origin: { kind: "occurrence", recurrenceName: "Renda", period: "2026-12" } });
    expect(occurrenceToObligation(occ({ status: "paid", paidAt: "2026-12-07T09:00:00Z", paymentMethod: "cash", realAmountCents: 120_000 }), rec)).toMatchObject({ estimated: false, manualPayment: { method: "off_bank", date: "2026-12-07" } });
    expect(occurrenceToObligation(occ({ status: "paid", paidAmountCents: 120_000 }), rec)).toMatchObject({ bankMatchedCents: 120_000, manualPayment: null });
    expect(occurrenceToObligation(occ({ status: "cancelled" }), rec).cancelled).toBe(true);
    expect(occurrenceToObligation(occ({ invoiceId: "inv-9", paidAmountCents: 50_000 }), rec)).toMatchObject({ invoiceId: "inv-9", bankMatchedCents: 0 });
  });

  it("o «A pagar» do ecrã a sério lê as recorrências do servidor (uma vez)", async () => {
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/payable-recurrences") return [rec];
      if (path === "/api/payable-recurrences/occurrences?period=2026-12") return [occ()];
      if (path.startsWith("/api/payable-recurrences/occurrences?period=")) return [];
      throw new Error(`GET inesperado ${path}`);
    });
    const adapter = new HttpLivePayablesAdapter(new HttpLiveFinanceSource(), () => "2026-12-06");
    const list = await adapter.listObligations();
    expect(list.map((o) => o.id)).toEqual(["occ-1"]);
    await adapter.listObligations();
    expect(api.apiGet.mock.calls.filter(([p]) => p === "/api/payable-recurrences")).toHaveLength(1);
  });
});

describe("Registar pagamento no calendário grava no servidor (2026-12-06)", () => {
  const plan = (lines: BatchPlan["lines"], credits: BatchPlan["credits"] = []): BatchPlan => ({ lines, credits, grossCents: 0, creditCents: 0, netCents: 0 });
  const line = (kind: "invoice" | "occurrence" | "commitment", o: Partial<BatchPlan["lines"][number]> = {}) => ({ kind, sourceId: `${kind}-1`, amountCents: 1_000, compensatedCents: 0, moneyCents: 1_000, settlesAll: true, ...o });

  it("fatura (parcial com valor) e recorrência (inteira) → PATCH no servidor", async () => {
    api.apiPatch.mockResolvedValue({});
    const adapter = new HttpLivePayablesAdapter(new HttpLiveFinanceSource(), () => "2026-12-06");
    await adapter.applyBatchPayment(plan([line("invoice", { settlesAll: false, moneyCents: 400 }), line("occurrence")]), { method: "off_bank", date: "2026-12-06", mode: "each" });
    expect(api.apiPatch).toHaveBeenCalledWith("/api/invoices/invoice-1/paid", { paidAt: "2026-12-06", channel: "off_bank", amountCents: 400 });
    expect(api.apiPatch).toHaveBeenCalledWith("/api/payable-recurrences/occurrences/occurrence-1/pay", { paidAt: "2026-12-06", paymentMethod: "cash" });
  });

  it("o que o servidor não sabe fazer é recusado antes de gravar alguma coisa", async () => {
    const adapter = new HttpLivePayablesAdapter(new HttpLiveFinanceSource(), () => "2026-12-06");
    const pay = { method: "company_account" as const, date: "2026-12-06", mode: "each" as const };
    await expect(adapter.applyBatchPayment(plan([line("invoice"), line("occurrence", { settlesAll: false })]), pay)).rejects.toBeInstanceOf(PayablesValidationError);
    await expect(adapter.applyBatchPayment(plan([line("invoice", { compensatedCents: 200 })], [{ sourceId: "nc-1", appliedCents: 200 }]), pay)).rejects.toBeInstanceOf(PayablesValidationError);
    expect(api.apiPatch).not.toHaveBeenCalled();
  });
});

describe("Criar e editar recorrências no servidor (fase 2, 2026-12-06)", () => {
  const draft = {
    name: "Renda", supplierId: "sup-1", payeeName: "Imobiliária Exemplo", employeeId: null, kind: "fixed_contract" as const, categoryId: "c1",
    estimatedCents: 180_000, dayOfMonth: 8, startDate: "2027-01-01", endDate: null, paymentMethod: "transfer" as const, requiresInvoice: true,
    paymentPeriodOffset: 0 as const, vat: { mode: "included" as const, rate: 23 }, notes: "",
  };
  function routeCatalog() {
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/invoices") return [];
      if (path === "/api/invoices/lines") return [];
      if (path.startsWith("/api/financial-base/cost-center-groups")) return [{ id: "g1", name: "Ocupação", isActive: true }];
      if (path.startsWith("/api/financial-base/cost-center-categories")) return [{ id: "c1", groupId: "g1", name: "Renda", isActive: true }];
      if (path.startsWith("/api/financial-base/suppliers")) return [];
      if (path.startsWith("/api/invoices/email-intake")) return null;
      if (path === "/api/payable-recurrences/employees") return [{ id: "e1", fullName: "Ana Exemplo", status: "inactive" }];
      return [];
    });
  }

  it("criar: o grupo da categoria vai junto (como a página anterior) e o IVA grava-se a seguir", async () => {
    routeCatalog();
    api.apiPost.mockResolvedValue({ id: "rec-9" });
    api.apiPatch.mockResolvedValue({});
    const adapter = new HttpRecurrencesAdapter(new HttpLiveFinanceSource());
    expect(await adapter.create(draft)).toBe("rec-9");
    expect(api.apiPost).toHaveBeenCalledWith("/api/payable-recurrences", expect.objectContaining({ costCenterId: "g1", costCenterCategoryId: "c1", type: "fixed_contract", frequency: "monthly", startDate: "2027-01-01", supplierName: "Imobiliária Exemplo", estimatedAmountCents: 180_000 }));
    expect(api.apiPatch).toHaveBeenCalledWith("/api/payable-recurrences/rec-9", { vatRate: 23, vatIncluded: true });
  });

  it("encerrar leva a data; colaboradores vêm do módulo das recorrências", async () => {
    routeCatalog();
    api.apiPatch.mockResolvedValue({});
    const adapter = new HttpRecurrencesAdapter(new HttpLiveFinanceSource());
    await adapter.changeStatus("rec-1", "close", "2026-12-31");
    expect(api.apiPatch).toHaveBeenCalledWith("/api/payable-recurrences/rec-1/close", { closedAt: "2026-12-31" });
    expect(await adapter.listEmployees()).toEqual([{ id: "e1", name: "Ana Exemplo", active: false }]);
  });
});
