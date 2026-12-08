import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "./entities/invoice.ts";
import type { Obligation } from "./entities/obligation.ts";
import { derivePaymentState } from "./entities/payment-state.ts";
import { planBatchPayment } from "./services/batch-payment.ts";
import { buildPayables, commitmentProblems, filterPayables, groupBySupplier, groupByUrgency, supplierBalance, totalsOf, urgencyGroup } from "./services/payables.ts";

const TODAY = "2026-12-04";

const invoice = (over: Partial<FinanceInvoice> = {}): FinanceInvoice => ({
  id: "inv-1", documentType: "invoice", reviewStatus: "confirmed",
  supplier: { id: "sup-1", name: "Distribuidora Exemplo", nif: "500000000" },
  number: "FT A/1", issueDate: "2026-11-20", dueDate: "2026-12-20", totalCents: 10_000, vatCents: 1_870,
  categoryId: "cat-1", categoryFromHistory: true, lines: [], readSource: "qr_at", lowConfidenceFields: [],
  documentName: "fatura.pdf", documentUrl: null, sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
  origin: { channel: "upload", at: "2026-11-20T10:00:00Z", by: "Utilizadora", emailFrom: null }, bankMovements: [], history: [], qrVat: null,
  ...over,
});
const credit = (over: Partial<FinanceInvoice> = {}) => invoice({ id: "nc-1", documentType: "credit_note", number: "NC A/1", dueDate: null, totalCents: -3_000, ...over });

const obligation = (over: Partial<Obligation> = {}): Obligation => ({
  id: "occ-1", origin: { kind: "occurrence", recurrenceName: "Renda", period: "2026-12", requiresInvoice: true },
  supplierId: "sup-imob", payeeName: "Imobiliária", categoryId: "cat-renda", dueDate: "2026-12-08", amountCents: 50_000,
  estimated: false, invoiceId: null, bankMatchedCents: 0, manualPayment: null, cancelled: false, suggestedInvoiceIds: [], createdOn: "2026-11-01",
  ...over,
});

describe("Estado de pagamento — compensação (adenda ADR-0047)", () => {
  it("notas de crédito que cobrem tudo → «Paga por compensação»", () => {
    expect(derivePaymentState({ totalCents: 3_000, bankMatchedCents: 0, manualPayment: null, dueDate: null, compensatedCents: 3_000 }, TODAY).kind).toBe("paid_compensated");
  });
  it("compensação + banco que cobrem tudo → «Paga»", () => {
    expect(derivePaymentState({ totalCents: 10_000, bankMatchedCents: 7_000, manualPayment: null, dueDate: null, compensatedCents: 3_000 }, TODAY).kind).toBe("paid_confirmed");
  });
  it("pagamento parcial à mão deixa o resto em falta", () => {
    expect(derivePaymentState({ totalCents: 10_000, bankMatchedCents: 0, manualPayment: { method: "company_account", date: TODAY, amountCents: 4_000 }, dueDate: null }, TODAY)).toEqual({ kind: "partially_paid", remainingCents: 6_000 });
  });
});

describe("A pagar — linhas", () => {
  it("faturas por rever ficam de fora; confirmadas contam pelo que falta", () => {
    const items = buildPayables([invoice(), invoice({ id: "inv-2", reviewStatus: "to_review" }), invoice({ id: "inv-3", bankMatchedCents: 2_500 })], [], TODAY);
    expect(items.map((i) => [i.key, i.openCents])).toEqual([["invoice:inv-1", 10_000], ["invoice:inv-3", 7_500]]);
  });

  it("nota de crédito: por aplicar = total − reembolsado pelo banco − já aplicado", () => {
    const [nc] = buildPayables([credit({ bankMatchedCents: -500, creditAppliedCents: 1_000 })], [], TODAY);
    expect(nc).toMatchObject({ kind: "credit_note", openCents: 1_500 });
    expect(buildPayables([credit({ creditAppliedCents: 3_000 })], [], TODAY)).toEqual([]);
  });

  it("obrigação com fatura associada ou cancelada não aparece (nunca a dobrar)", () => {
    expect(buildPayables([], [obligation({ invoiceId: "inv-1" }), obligation({ id: "o2", cancelled: true })], TODAY)).toEqual([]);
  });

  it("ocorrência paga à mão pela conta da empresa → a confirmar no banco, com «falta a fatura»", () => {
    const [i] = buildPayables([], [obligation({ manualPayment: { method: "company_account", date: "2026-12-02" } })], TODAY);
    expect(i.state).toEqual({ kind: "paid_pending_bank", paidOn: "2026-12-02" });
    expect(i.openCents).toBe(0);
    expect(i.missingInvoice).toBe(true);
    const [s] = buildPayables([], [obligation({ origin: { kind: "occurrence", recurrenceName: "Salários", period: "2026-12", requiresInvoice: false }, manualPayment: { method: "company_account", date: "2026-12-02" } })], TODAY);
    expect(s.missingInvoice).toBe(false);
  });

  it("referência de uma ocorrência diz a recorrência e o mês", () => {
    expect(buildPayables([], [obligation()], TODAY)[0].reference).toBe("Renda · dez. 2026");
  });
});

describe("A pagar — grupos e totais", () => {
  it("grupos por urgência", () => {
    expect(urgencyGroup(null, TODAY)).toBe("no_due");
    expect(urgencyGroup("2026-12-03", TODAY)).toBe("overdue");
    expect(urgencyGroup("2026-12-04", TODAY)).toBe("this_week");
    expect(urgencyGroup("2026-12-11", TODAY)).toBe("this_week");
    expect(urgencyGroup("2026-12-12", TODAY)).toBe("next_30");
    expect(urgencyGroup("2027-01-03", TODAY)).toBe("next_30");
    expect(urgencyGroup("2027-01-04", TODAY)).toBe("later");
  });

  it("estimativas contam como Previsto, nunca como confirmado", () => {
    const items = buildPayables([invoice()], [obligation({ estimated: true, amountCents: 6_000 })], TODAY);
    expect(totalsOf(items)).toEqual({ confirmedCents: 10_000, estimatedCents: 6_000 });
  });

  it("só aparecem os grupos com linhas, pela ordem fixa", () => {
    const items = buildPayables([invoice({ dueDate: "2026-11-30" }), invoice({ id: "inv-2", dueDate: null })], [obligation()], TODAY);
    expect(groupByUrgency(items, TODAY).map((g) => g.key)).toEqual(["overdue", "no_due", "this_week"]);
  });

  it("saldo do fornecedor desconta as notas de crédito; previsto à parte", () => {
    const items = buildPayables([invoice(), credit()], [obligation({ supplierId: "sup-1", estimated: true, amountCents: 2_000 })], TODAY);
    expect(supplierBalance(items)).toEqual({ openCents: 10_000, creditCents: 3_000, owedCents: 7_000, estimatedCents: 2_000 });
    expect(supplierBalance(buildPayables([invoice({ totalCents: 1_000 }), credit()], [], TODAY)).owedCents).toBe(-2_000);
  });

  it("vista por fornecedor ignora quem só tem créditos", () => {
    const items = buildPayables([invoice(), credit({ supplier: { id: "sup-2", name: "Outro", nif: "1" } })], [], TODAY);
    expect(groupBySupplier(items).map((g) => g.key)).toEqual(["sup-1"]);
  });

  it("filtros: fornecedor mantém as notas de crédito dele; pesquisa por número", () => {
    const items = buildPayables([invoice(), credit(), invoice({ id: "inv-9", number: "FT B/9", supplier: { id: "sup-2", name: "Outro", nif: "1" } })], [], TODAY);
    const base = { search: "", supplierKey: null, kind: "all" as const, categoryId: null };
    expect(filterPayables(items, { ...base, supplierKey: "sup-1", kind: "invoice" }).map((i) => i.key)).toEqual(["invoice:inv-1", "credit_note:nc-1"]);
    expect(filterPayables(items, { ...base, search: "b/9" }).map((i) => i.key)).toEqual(["invoice:inv-9"]);
  });

  it("compromisso pontual exige a quem, valor, vencimento e categoria", () => {
    expect(commitmentProblems({ supplierId: null, payeeName: " ", amountCents: 0, dueDate: null, categoryId: null, documentName: null })).toHaveLength(4);
    expect(commitmentProblems({ supplierId: null, payeeName: "Câmara", amountCents: 100, dueDate: TODAY, categoryId: "c", documentName: null })).toEqual([]);
  });
});

describe("Registar pagamento em lote", () => {
  const items = buildPayables(
    [invoice(), invoice({ id: "inv-2", number: "FT A/2", totalCents: 5_000 }), credit(), invoice({ id: "inv-x", number: "FT X/1", supplier: { id: "sup-2", name: "Outro", nif: "1" } })],
    [obligation()],
    TODAY,
  );
  const cmd = { creditNoteIds: [] as string[], method: "company_account" as const, date: TODAY, mode: "single" as const };

  it("notas de crédito do mesmo fornecedor → paga-se o líquido", () => {
    const r = planBatchPayment(items, { ...cmd, lines: [{ kind: "invoice", sourceId: "inv-1", amountCents: 10_000 }, { kind: "invoice", sourceId: "inv-2", amountCents: 5_000 }], creditNoteIds: ["nc-1"] });
    expect(r.ok && r.plan).toMatchObject({ grossCents: 15_000, creditCents: 3_000, netCents: 12_000, credits: [{ sourceId: "nc-1", appliedCents: 3_000 }] });
    expect(r.ok && r.plan.lines[0]).toMatchObject({ compensatedCents: 3_000, moneyCents: 7_000, settlesAll: true });
  });

  it("crédito maior que as faturas só aplica o necessário", () => {
    const r = planBatchPayment(items, { ...cmd, lines: [{ kind: "invoice", sourceId: "inv-2", amountCents: 2_000 }], creditNoteIds: ["nc-1"] });
    expect(r.ok && r.plan).toMatchObject({ creditCents: 2_000, netCents: 0, lines: [{ settlesAll: false }] });
  });

  it("recusa pagar mais do que falta, zero, ou uma só transferência para fornecedores diferentes", () => {
    const r = planBatchPayment(items, { ...cmd, lines: [{ kind: "invoice", sourceId: "inv-1", amountCents: 10_001 }, { kind: "invoice", sourceId: "inv-x", amountCents: 0 }] });
    expect(r.ok ? [] : r.problems).toEqual([
      "FT A/1: não se pode pagar mais do que falta.",
      "FT X/1: o valor tem de ser maior que zero.",
      "Uma só transferência só para documentos do mesmo fornecedor.",
    ]);
  });

  it("notas de crédito só com faturas do mesmo fornecedor", () => {
    const other = planBatchPayment(items, { ...cmd, mode: "each", lines: [{ kind: "invoice", sourceId: "inv-x", amountCents: 100 }], creditNoteIds: ["nc-1"] });
    expect(other.ok ? [] : other.problems).toEqual(["As notas de crédito só se aplicam a faturas do mesmo fornecedor."]);
    const occ = planBatchPayment(buildPayables([credit({ supplier: { id: "sup-imob", name: "Imobiliária", nif: "2" } })], [obligation()], TODAY), { ...cmd, lines: [{ kind: "occurrence", sourceId: "occ-1", amountCents: 100 }], creditNoteIds: ["nc-1"] });
    expect(occ.ok ? [] : occ.problems).toEqual(["As notas de crédito aplicam-se a faturas."]);
  });
});
