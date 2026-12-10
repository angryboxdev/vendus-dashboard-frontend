import { describe, expect, it } from "vitest";
import { derivePaymentState, outstandingCents } from "./entities/payment-state.ts";
import { completionMessage, summarizeIntake, validateFiles, type ReceivedDocument } from "./entities/received-document.ts";
import { inPeriod, periodBounds, periodLabel, shiftPeriod } from "./entities/period.ts";
import { canAutoConfirm, canConfirm, queuePosition, reviewIssues, shouldOpenDetail, supplierWithSameNif } from "./services/review.ts";
import type { FinanceInvoice } from "./entities/invoice.ts";

// Dados fictícios.
const TODAY = "2026-12-01";

describe("Estado de pagamento (ADR-0047)", () => {
  const base = { totalCents: 10_000, bankMatchedCents: 0, manualPayment: null, dueDate: "2026-12-15" };

  it("sem pagamento e antes do vencimento → Por pagar pelo total", () => {
    expect(derivePaymentState(base, TODAY)).toEqual({ kind: "to_pay", remainingCents: 10_000 });
  });

  it("vencida → Em atraso, com os dias", () => {
    expect(derivePaymentState({ ...base, dueDate: "2026-11-21" }, TODAY)).toEqual({ kind: "overdue", remainingCents: 10_000, daysOverdue: 10 });
  });

  it("o banco cobre tudo → Paga ✓ (associar o movimento é pagar)", () => {
    expect(derivePaymentState({ ...base, bankMatchedCents: 10_000 }, TODAY).kind).toBe("paid_confirmed");
  });

  it("banco cobre tudo mesmo com pagamento registado à mão → Paga ✓", () => {
    const s = derivePaymentState({ ...base, bankMatchedCents: 10_000, manualPayment: { method: "company_account", date: "2026-11-30" } }, TODAY);
    expect(s.kind).toBe("paid_confirmed");
  });

  it("banco cobre parte → Paga parcialmente, falta o resto (que conta em «A pagar»)", () => {
    const s = derivePaymentState({ ...base, bankMatchedCents: 4_000 }, TODAY);
    expect(s).toEqual({ kind: "partially_paid", remainingCents: 6_000 });
    expect(outstandingCents(s)).toBe(6_000);
  });

  it("registada com conta da empresa e sem movimento → a confirmar no banco (não conta em «A pagar»)", () => {
    const s = derivePaymentState({ ...base, manualPayment: { method: "company_account", date: "2026-11-30" } }, TODAY);
    expect(s).toEqual({ kind: "paid_pending_bank", paidOn: "2026-11-30" });
    expect(outstandingCents(s)).toBe(0);
  });

  it("meio sem extrato → Paga fora do banco (final)", () => {
    const s = derivePaymentState({ ...base, dueDate: "2026-01-01", manualPayment: { method: "off_bank", date: "2026-11-30" } }, TODAY);
    expect(s.kind).toBe("paid_off_bank");
  });

  it("nota de crédito usa o valor absoluto", () => {
    expect(derivePaymentState({ ...base, totalCents: -5_000, bankMatchedCents: -5_000 }, TODAY).kind).toBe("paid_confirmed");
  });
});

const doc = (status: ReceivedDocument["status"]): ReceivedDocument => ({
  id: status, fileName: `${status}.pdf`, channel: "upload", status, attempts: 1, invoiceId: null, errorMessage: null, autoConfirmed: false, receivedAt: "2026-12-01T10:00:00Z",
});

describe("Documentos recebidos", () => {
  it("resume o progresso de um lote", () => {
    const p = summarizeIntake([doc("ready"), doc("reading"), doc("received"), doc("duplicate"), doc("read_error")]);
    expect(p).toMatchObject({ total: 5, done: 3, inProgress: 2, ready: 1, duplicates: 1, failed: 1, percent: 60 });
  });

  it("mensagem do fim do lote", () => {
    expect(completionMessage(summarizeIntake([doc("ready"), doc("ready"), doc("ready"), doc("duplicate")]))).toBe("3 faturas prontas a rever · 1 já existia");
    expect(completionMessage(summarizeIntake([doc("not_invoice")]))).toBe("1 precisa de atenção");
  });

  it("recusa tipos e tamanhos inválidos e corta acima de 50 ficheiros", () => {
    const ok = { name: "a.pdf", type: "application/pdf", size: 1000 };
    const r = validateFiles([ok, { name: "b.docx", type: "application/msword", size: 10 }, { name: "c.png", type: "image/png", size: 30 * 1024 * 1024 }]);
    expect(r.accepted).toEqual([0]);
    expect(r.rejected.map((x) => x.reason)).toEqual(["type", "size"]);
    const many = validateFiles(Array.from({ length: 55 }, () => ok));
    expect(many.accepted).toHaveLength(50);
    expect(many.tooMany).toBe(true);
  });
});

const invoice = (over: Partial<FinanceInvoice> = {}): FinanceInvoice => ({
  id: "inv-1", documentType: "invoice", reviewStatus: "to_review",
  supplier: { id: "sup-1", name: "Distribuidora Exemplo", nif: "500000000" },
  number: "FT A/1", issueDate: "2026-11-20", dueDate: "2026-12-20", totalCents: 12_300, vatCents: 2_300,
  categoryId: "cat-1", categoryFromHistory: true, lines: [], readSource: "qr_at", lowConfidenceFields: [],
  documentName: "fatura.pdf", documentUrl: null, sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
  origin: { channel: "upload", at: "2026-11-20T10:00:00Z", by: "Utilizadora", emailFrom: null }, bankMovements: [], history: [], qrVat: null,
  ...over,
});
const line = (totalCents: number, categoryId: string | null = "cat-1") => ({ id: `l${totalCents}${categoryId}`, description: "Artigo", quantity: 1, unitCents: totalCents, vatRate: 23, totalCents, categoryId });

describe("Revisão", () => {
  it("fatura completa pode ser confirmada", () => {
    expect(canConfirm(invoice())).toBe(true);
  });

  it("campos em falta bloqueiam", () => {
    const issues = reviewIssues(invoice({ number: "", categoryId: null }));
    expect(issues.filter((i) => i.blocking).map((i) => i.field)).toEqual(["number", "category"]);
  });

  it("categoria pode vir das linhas", () => {
    expect(canConfirm(invoice({ categoryId: null, lines: [line(12_300)] }))).toBe(true);
  });

  it("linhas que não somam o total bloqueiam e abrem o Detalhe", () => {
    const inv = invoice({ lines: [line(10_000)] });
    expect(canConfirm(inv)).toBe(false);
    expect(shouldOpenDetail(inv)).toBe(true);
  });

  it("linhas com categorias diferentes abrem o Detalhe; uma só categoria não", () => {
    expect(shouldOpenDetail(invoice({ lines: [line(6_000, "cat-1"), line(6_300, "cat-2")] }))).toBe(true);
    // Lista compacta (2026-12-05): com linhas, o detalhe abre sempre.
    expect(shouldOpenDetail(invoice({ lines: [line(6_000), line(6_300)] }))).toBe(true);
    expect(shouldOpenDetail(invoice({ lines: [] }))).toBe(false);
  });

  it("fornecedor sem NIF e possível duplicada avisam mas não bloqueiam", () => {
    const issues = reviewIssues(invoice({ supplier: { id: null, name: "Feira", nif: null }, possibleDuplicateOf: "inv-0" }));
    expect(issues.map((i) => i.kind)).toEqual(["identity", "duplicate"]);
    expect(issues.every((i) => !i.blocking)).toBe(true);
  });

  it("dúvidas da leitura aparecem como aviso", () => {
    expect(reviewIssues(invoice({ lowConfidenceFields: ["dueDate"] }))).toEqual([
      expect.objectContaining({ field: "dueDate", kind: "low_confidence", blocking: false }),
    ]);
  });

  it("um NIF = um fornecedor: encontra o existente com NIF escrito de outra forma", () => {
    const suppliers = [{ id: "sup-1", name: "Distribuidora Exemplo", nif: "500000000" }];
    expect(supplierWithSameNif("500 000-000", suppliers)?.id).toBe("sup-1");
    expect(supplierWithSameNif("500000000", suppliers, "sup-1")).toBeNull();
    expect(supplierWithSameNif("", suppliers)).toBeNull();
  });

  it("confirmação automática só com QR da AT, fornecedor conhecido, categoria do histórico e a opção ligada", () => {
    expect(canAutoConfirm(invoice(), true)).toBe(true);
    expect(canAutoConfirm(invoice(), false)).toBe(false);
    expect(canAutoConfirm(invoice({ readSource: "ai" }), true)).toBe(false);
    expect(canAutoConfirm(invoice({ supplier: { id: null, name: "Novo", nif: "500000001" } }), true)).toBe(false);
    expect(canAutoConfirm(invoice({ categoryFromHistory: false }), true)).toBe(false);
    expect(canAutoConfirm(invoice({ possibleDuplicateOf: "x" }), true)).toBe(false);
  });

  it("posição na fila e a seguinte", () => {
    expect(queuePosition(["a", "b", "c"], "b")).toEqual({ index: 2, total: 3, nextId: "c" });
    expect(queuePosition(["a", "b", "c"], "c")).toEqual({ index: 3, total: 3, nextId: "a" });
    expect(queuePosition(["a"], "a")).toEqual({ index: 1, total: 1, nextId: null });
  });
});

describe("Período", () => {
  it("limites, pertença, navegação e rótulo", () => {
    expect(periodBounds({ kind: "month", year: 2026, index: 2 })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodBounds({ kind: "quarter", year: 2026, index: 4 })).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(inPeriod({ kind: "month", year: 2026, index: 11 }, "2026-11-30")).toBe(true);
    expect(shiftPeriod({ kind: "month", year: 2026, index: 1 }, -1)).toEqual({ kind: "month", year: 2025, index: 12 });
    expect(shiftPeriod({ kind: "quarter", year: 2026, index: 4 }, 1)).toEqual({ kind: "quarter", year: 2027, index: 1 });
    expect(periodLabel({ kind: "month", year: 2026, index: 11 })).toBe("Novembro 2026");
  });
});

import { dueLabel, dueUrgency, sortByUrgency } from "./entities/due-date.ts";

describe("Vencimento como alerta", () => {
  it("relativo e por urgência", () => {
    expect(dueLabel(dueUrgency("2026-11-29", TODAY))).toBe("venceu há 2 dias");
    expect(dueLabel(dueUrgency("2026-11-30", TODAY))).toBe("venceu ontem");
    expect(dueLabel(dueUrgency("2026-12-01", TODAY))).toBe("vence hoje");
    expect(dueLabel(dueUrgency("2026-12-02", TODAY))).toBe("vence amanhã");
    expect(dueLabel(dueUrgency("2026-12-08", TODAY))).toBe("vence em 7 dias");
    expect(dueUrgency("2026-12-09", TODAY).kind).toBe("later");
    expect(dueUrgency(null, TODAY).kind).toBe("none");
  });

  it("já paga → sem urgência", () => {
    expect(dueUrgency("2026-11-01", TODAY, false).kind).toBe("none");
  });

  it("«Por rever»: urgentes primeiro (a mais cedo à frente), depois por data mais recente", () => {
    const items = [
      { id: "longe-recente", dueDate: "2027-01-10", issueDate: "2026-11-30" },
      { id: "em-3-dias", dueDate: "2026-12-04", issueDate: "2026-11-01" },
      { id: "vencida", dueDate: "2026-11-25", issueDate: "2026-11-02" },
      { id: "sem-vencimento", dueDate: null, issueDate: "2026-11-20" },
    ];
    expect(sortByUrgency(items, TODAY).map((i) => i.id)).toEqual(["vencida", "em-3-dias", "longe-recente", "sem-vencimento"]);
  });
});

import { canRegisterPayment, neighbours, vatBreakdown } from "./services/invoice-sheet.ts";

describe("Ficha da fatura", () => {
  it("quadro de IVA por taxa a partir das linhas (valores com IVA)", () => {
    const inv = invoice({ totalCents: 13_600, lines: [line(10_600, "cat-1"), { ...line(3_000, "cat-1"), id: "l2", vatRate: 6 }].map((l, k) => ({ ...l, vatRate: k === 0 ? 6 : 23 })) });
    expect(vatBreakdown(inv)).toEqual([
      { rate: 23, baseCents: 2_439, vatCents: 561 },
      { rate: 6, baseCents: 10_000, vatCents: 600 },
    ]);
  });

  it("sem linhas: uma só linha com base = total − IVA e taxa desconhecida", () => {
    expect(vatBreakdown(invoice())).toEqual([{ rate: null, baseCents: 10_000, vatCents: 2_300 }]);
  });

  it("«Registar pagamento» só com valor em dívida, em faturas confirmadas (não notas de crédito)", () => {
    expect(canRegisterPayment(invoice({ reviewStatus: "confirmed" }), TODAY)).toBe(true);
    expect(canRegisterPayment(invoice({ reviewStatus: "to_review" }), TODAY)).toBe(false);
    expect(canRegisterPayment(invoice({ reviewStatus: "confirmed", bankMatchedCents: 12_300 }), TODAY)).toBe(false);
    expect(canRegisterPayment(invoice({ reviewStatus: "confirmed", manualPayment: { method: "company_account", date: TODAY } }), TODAY)).toBe(false);
    expect(canRegisterPayment(invoice({ reviewStatus: "confirmed", bankMatchedCents: 5_000 }), TODAY)).toBe(true);
    expect(canRegisterPayment(invoice({ reviewStatus: "confirmed", documentType: "credit_note", totalCents: -100 }), TODAY)).toBe(false);
  });

  it("vizinhas para ← →", () => {
    expect(neighbours(["a", "b", "c"], "b")).toEqual({ previousId: "a", nextId: "c", index: 2, total: 3 });
    expect(neighbours(["a", "b"], "a")).toEqual({ previousId: null, nextId: "b", index: 1, total: 2 });
    expect(neighbours(["a"], "x")).toEqual({ previousId: null, nextId: null, index: 0, total: 1 });
  });
});

import { applyMismatchFix, diagnoseLinesMismatch } from "./services/lines-mismatch.ts";

describe("Linhas que não batem com o total — diagnóstico e correção", () => {
  const l = (id: string, totalCents: number, vatRate: number) => ({ id, description: id, quantity: 1, unitCents: totalCents, vatRate, totalCents, categoryId: "cat-1" });

  it("bate certo → sem diagnóstico", () => {
    expect(diagnoseLinesMismatch(invoice({ totalCents: 300, lines: [l("a", 100, 23), l("b", 200, 23)] }))).toBeNull();
  });

  it("lida por QR: diz em que taxa falta e propõe a linha; nunca propõe mudar o total", () => {
    const inv = invoice({ readSource: "qr_at", totalCents: 33_410, qrVat: [{ rate: 6, baseCents: 31_519, vatCents: 1_891 }], lines: [l("mozz", 21_900, 6), l("natas", 9_200, 6)] });
    const d = diagnoseLinesMismatch(inv)!;
    expect(d.cause).toBe("missing_by_rate");
    expect(d.message).toMatch(/faltam 23,10\s€ na taxa de 6%/);
    expect(d.fixes).toEqual([{ kind: "add_line", amountCents: 2_310, vatRate: 6, label: expect.stringMatching(/23,10/) }]);
    expect(d.fixes.every((f) => f.kind === "add_line")).toBe(true);
    const fixed = applyMismatchFix(inv, d.fixes[0]!, "nova");
    expect(diagnoseLinesMismatch(fixed)).toBeNull();
    expect(fixed.totalCents).toBe(33_410);
    // A linha acrescentada não herda categoria: tem de ser descrita e classificada (IVA dedutível).
    expect(fixed.lines.at(-1)).toMatchObject({ description: "", categoryId: null, addedToReconcile: true });
    expect(canConfirm(fixed)).toBe(false);
    expect(reviewIssues(fixed).find((i) => i.field === "lines")?.message).toMatch(/linha acrescentada de 23,10/);
    const described = { ...fixed, lines: fixed.lines.map((x) => (x.id === "nova" ? { ...x, description: "Iogurtes", categoryId: "cat-1" } : x)) };
    expect(canConfirm(described)).toBe(true);
  });

  it("QR com duas taxas: aponta só a taxa errada", () => {
    const inv = invoice({ readSource: "qr_at", totalCents: 1_000 + 1_230, qrVat: [{ rate: 6, baseCents: 943, vatCents: 57 }, { rate: 23, baseCents: 1_000, vatCents: 230 }], lines: [l("a", 1_000, 6), l("b", 1_000, 23)] });
    const d = diagnoseLinesMismatch(inv)!;
    expect(d.message).toMatch(/2,30\s€ na taxa de 23%/);
    expect(d.message).not.toMatch(/taxa de 6%/);
  });

  it("linhas lidas sem IVA → converter para valores com IVA", () => {
    const inv = invoice({ readSource: "ai", totalCents: 19_680, lines: [l("caixas", 10_000, 23), l("sacos", 6_000, 23)] });
    const d = diagnoseLinesMismatch(inv)!;
    expect(d.cause).toBe("net_lines");
    const fixed = applyMismatchFix(inv, d.fixes[0]!, "x");
    expect(fixed.lines.map((x) => x.totalCents)).toEqual([12_300, 7_380]);
    // O preço unitário é sem IVA: não se mexe (antes ficava com o IVA e o servidor cobrava-o duas vezes).
    expect(fixed.lines.map((x) => x.unitCents)).toEqual([10_000, 6_000]);
    expect(diagnoseLinesMismatch(fixed)).toBeNull();
  });

  it("poucos cêntimos → arredondamento na última linha", () => {
    const inv = invoice({ totalCents: 303, lines: [l("a", 100, 23), l("b", 200, 23)] });
    const d = diagnoseLinesMismatch(inv)!;
    expect(d.cause).toBe("rounding");
    expect(diagnoseLinesMismatch(applyMismatchFix(inv, d.fixes[0]!, "x"))).toBeNull();
  });

  it("nunca propõe mudar o total (nem sem QR); linhas a mais → desconto", () => {
    const missing = diagnoseLinesMismatch(invoice({ readSource: "layout", totalCents: 5_000, lines: [l("a", 3_000, 23)] }))!;
    expect(missing.cause).toBe("missing");
    expect(missing.fixes.map((f) => f.kind)).toEqual(["add_line"]);
    const excess = diagnoseLinesMismatch(invoice({ readSource: "layout", totalCents: 2_000, lines: [l("a", 3_000, 23)] }))!;
    expect(excess.cause).toBe("excess");
    expect(excess.fixes[0]).toMatchObject({ kind: "add_line", amountCents: -1_000 });
  });
});

import { groupRows, locateLine, similarWord, type TextItem } from "./services/line-locator.ts";

describe("Encontrar a linha no documento", () => {
  // Texto fictício como o pdf.js o devolve (y = linha de base, a contar de baixo).
  const t = (str: string, x: number, y: number, page = 1): TextItem => ({ page, str, x, y, width: str.length * 5, height: 9 });
  const items = [
    t("Fatura FT 2026A/4182", 50, 760),
    t("Farinha tipo 00 — 25 kg", 50, 600), t("1", 330, 600), t("6%", 380, 600), t("387,45 €", 500, 600),
    t("Tomate pelado — 12 latas", 50, 580), t("1", 330, 580), t("6%", 380, 581), t("241,20 €", 500, 580),
    t("Azeite virgem extra — 5 L", 50, 560), t("213,50 €", 500, 560),
    t("TOMATE PELADO 2,5KG", 50, 700, 2), t("12", 330, 700, 2),
  ];

  it("agrupa pedaços à mesma altura numa linha", () => {
    const rows = groupRows(items);
    const tomate = rows.find((r) => r.text.startsWith("Tomate"))!;
    expect(tomate.text).toBe("Tomate pelado — 12 latas 1 6% 241,20 €");
    expect(tomate.page).toBe(1);
  });

  it("encontra pela descrição e desempata pelo valor", () => {
    const rows = groupRows(items);
    expect(locateLine(rows, { description: "Tomate pelado — 12 latas", totalCents: 24_120 })?.page).toBe(1);
    expect(locateLine(rows, { description: "Azeite virgem extra", totalCents: 21_350 })?.text).toMatch(/^Azeite/);
  });

  it("acentos e maiúsculas não contam; só o valor também serve", () => {
    const rows = groupRows([t("AGUA MINERAL 1,5L", 50, 500), t("12,30", 400, 500)]);
    expect(locateLine(rows, { description: "Água mineral", totalCents: 1_230 })).not.toBeNull();
    expect(locateLine(rows, { description: "", totalCents: 1_230 })).not.toBeNull();
  });

  it("sem nada parecido → null", () => {
    expect(locateLine(groupRows(items), { description: "Detergente industrial", totalCents: 29_000 })).toBeNull();
  });
});

describe("Procura tolerante (descrições abreviadas no PDF)", () => {
  const t = (str: string, x: number, y: number): TextItem => ({ page: 1, str, x, y, width: str.length * 5, height: 9 });

  it("abreviaturas e letras dobradas contam como a mesma palavra", () => {
    expect(similarWord("ralado", "ral.")).toBe(true);
    expect(similarWord("mozzarella", "mozarela")).toBe(true);
    expect(similarWord("cheddar", "chedar")).toBe(true);
    expect(similarWord("tomate", "batata")).toBe(false);
    expect(similarWord("pizza", "pi")).toBe(false);
  });

  it("encontra «Q. Mozzarella ralado 100% Eurial kg» escrito «Q MOZARELA RAL. 100% EURIAL KG» no PDF", () => {
    const rows = groupRows([
      t("12345 Q MOZARELA RAL. 100% EURIAL KG", 40, 600), t("2,000", 330, 600), t("27,90", 420, 600),
      t("67890 Q CHEDDAR RALADO KG", 40, 580), t("49,54", 420, 580),
    ]);
    expect(locateLine(rows, { description: "Q. Mozzarella ralado 100% Eurial kg", totalCents: 5_915 })?.text).toMatch(/MOZARELA/);
  });
});

describe("Nota de crédito: linhas sem sinal, total negativo (2026-12-06, Nº 165)", () => {
  const l = (id: string, totalCents: number, vatRate: number) => ({ id, description: id, quantity: 1, unitCents: totalCents, vatRate, totalCents, categoryId: "cat-1" });

  it("as linhas batem com o total em valor absoluto → sem aviso nem bloqueio", () => {
    const nc = invoice({ documentType: "credit_note", readSource: "qr_at", totalCents: -695, vatCents: -130, qrVat: [{ rate: 23, baseCents: 565, vatCents: 130 }], lines: [l("ananas", 695, 23)] });
    expect(diagnoseLinesMismatch(nc)).toBeNull();
    expect(reviewIssues(nc).filter((i) => i.field === "lines")).toEqual([]);
  });

  it("numa nota de crédito com linha em falta, o diagnóstico continua a funcionar", () => {
    const nc = invoice({ documentType: "credit_note", readSource: "qr_at", totalCents: -1_000, qrVat: [{ rate: 23, baseCents: 813, vatCents: 187 }], lines: [l("a", 600, 23)] });
    const d = diagnoseLinesMismatch(nc)!;
    expect(d.cause).toBe("missing_by_rate");
    expect(d.fixes[0]).toMatchObject({ kind: "add_line", amountCents: 400, vatRate: 23 });
  });

  it("uma fatura normal continua a comparar com o total como está", () => {
    expect(diagnoseLinesMismatch(invoice({ totalCents: -695, lines: [l("a", 695, 23)] }))).not.toBeNull();
  });
});
