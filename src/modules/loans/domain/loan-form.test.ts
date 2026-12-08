import { describe, expect, it } from "vitest";
import { emptyLoanForm, parseNumber, readLoanForm, suggestFirstDueDate, toCents } from "./services/loan-form.ts";

// Dados fictícios (condições iguais ao empréstimo piloto, sem dados pessoais).
const filled = () => ({
  ...emptyLoanForm(),
  name: "Empréstimo de tesouraria",
  bankName: "Banco Exemplo",
  bankAccountId: "acc-1",
  debitDescription: "COBRANCA PRESTACAO",
  principal: "65 000,00",
  indexPct: "2,804",
  spreadPct: "1,25",
  tanPct: "4,054",
  graceMonths: "6",
  amortizationMonths: "54",
  contractDate: "2026-06-22",
  dueDay: "22",
  openingFeePct: "0,5",
  openingFeeMin: "200",
  monitoringFeePct: "1",
  monitoringFeeMin: "210",
  processingFee: "4,15",
});

describe("Formulário «Novo empréstimo»", () => {
  it("lê números em formato PT", () => {
    expect(parseNumber("65 000,00")).toBe(65000);
    expect(parseNumber("65.000,50")).toBe(65000.5);
    expect(parseNumber("4,054 %")).toBe(4.054);
    expect(parseNumber("abc")).toBeNull();
    expect(toCents("4,15")).toBe(415);
  });

  it("converte no pedido à API; sem 1.ª prestação indicada, sugere o dia do mês seguinte", () => {
    const r = readLoanForm(filled());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.terms).toMatchObject({ principalCents: 6_500_000, tanPct: 4.054, fixedSpreadPct: 1.25, indexPct: 2.804, graceMonths: 6, amortizationMonths: 54, firstDueDate: "2026-07-22", processingFeeCents: 415, openingFeeMinCents: 20_000, stampCreditPct: 0.6, stampFeesPct: 4 });
    expect(r.identity).toMatchObject({ name: "Empréstimo de tesouraria", product: null, debitDescription: "COBRANCA PRESTACAO" });
  });

  it("aponta o que falta, campo a campo", () => {
    const r = readLoanForm({ ...emptyLoanForm() });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors)).toEqual(expect.arrayContaining(["name", "bankName", "bankAccountId", "debitDescription", "principal", "tanPct", "amortizationMonths", "dueDay", "contractDate"]));
  });

  it("1.ª prestação antes da contratação é recusada; dia 31 em fevereiro fica no último dia", () => {
    const r = readLoanForm({ ...filled(), firstDueDate: "2026-06-01" });
    expect(r.ok ? null : r.errors.firstDueDate).toMatch(/depois da contratação/);
    expect(suggestFirstDueDate("2027-01-31", 31)).toBe("2027-02-28");
  });
});
