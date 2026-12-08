import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "./entities/invoice.ts";
import { draftFromInvoice, emptyRecurrenceDraft, isSalaryCategoryName, validateRecurrenceDraft } from "./services/recurrence-form.ts";

// Dados fictícios.
const ok = { ...emptyRecurrenceDraft("2026-12-06"), name: "Renda", payeeName: "Imobiliária Exemplo", supplierId: "sup-1", estimatedCents: 180_000, dayOfMonth: 8 };

describe("Formulário das recorrências (fase 2, 2026-12-06)", () => {
  it("nova: começa no dia 1 do mês seguinte, sem IVA, transferência", () => {
    expect(emptyRecurrenceDraft("2026-12-06")).toMatchObject({ startDate: "2027-01-01", vat: { mode: "exempt" }, paymentMethod: "transfer", dayOfMonth: 1 });
  });

  it("as regras do servidor, ditas antes de gravar", () => {
    expect(validateRecurrenceDraft(ok, "create")).toEqual([]);
    expect(validateRecurrenceDraft({ ...ok, name: " " }, "create")).toEqual(["Dê um nome à recorrência (ex.: «Renda da loja»)."]);
    expect(validateRecurrenceDraft({ ...ok, payeeName: "" }, "create")).toEqual(["Escolha ou escreva o fornecedor."]);
    expect(validateRecurrenceDraft({ ...ok, payeeName: "", kind: "payroll" }, "create")).toEqual(["Escolha o colaborador."]);
    expect(validateRecurrenceDraft({ ...ok, estimatedCents: 0 }, "create")).toEqual(["O valor previsto tem de ser maior que zero."]);
    expect(validateRecurrenceDraft({ ...ok, dayOfMonth: 32 }, "create")).toEqual(["O dia de pagamento vai de 1 a 31."]);
    expect(validateRecurrenceDraft({ ...ok, endDate: "2026-12-31" }, "create")).toEqual(["O fim tem de ser depois do início."]);
    expect(validateRecurrenceDraft({ ...ok, startDate: "" }, "edit")).toEqual([]);
  });

  it("salários: grupo ou subcategoria «Salários/Vencimentos/Ordenados», com ou sem acentos", () => {
    expect(isSalaryCategoryName("Salários")).toBe(true);
    expect(isSalaryCategoryName("Vencimentos e encargos")).toBe(true);
    expect(isSalaryCategoryName("Ordenado base")).toBe(true);
    expect(isSalaryCategoryName("Renda")).toBe(false);
    expect(isSalaryCategoryName(null)).toBe(false);
  });

  it("«Tornar recorrente»: fornecedor, categoria da maior linha, valor com IVA, dia do vencimento, mês seguinte, com fatura", () => {
    const inv = {
      supplier: { id: "sup-9", name: "Internet Exemplo", nif: "500000000" }, categoryId: null, totalCents: 4_999, issueDate: "2026-12-02", dueDate: "2026-12-15",
      lines: [
        { id: "a", description: "Router", quantity: 1, unitCents: 500, vatRate: 23, totalCents: 500, categoryId: "cat-equip" },
        { id: "b", description: "Mensalidade", quantity: 1, unitCents: 4_499, vatRate: 23, totalCents: 4_499, categoryId: "cat-telecom" },
      ],
    } as unknown as FinanceInvoice;
    expect(draftFromInvoice(inv, "2026-12-06")).toMatchObject({
      name: "Internet Exemplo", supplierId: "sup-9", payeeName: "Internet Exemplo", categoryId: "cat-telecom", estimatedCents: 4_999,
      dayOfMonth: 15, startDate: "2027-01-01", requiresInvoice: true, vat: { mode: "included", rate: 23 },
    });
  });
});
