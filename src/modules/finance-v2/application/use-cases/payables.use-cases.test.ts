import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore, InMemoryInvoiceApiAdapter, InMemoryPayablesAdapter } from "../../adapters/out/in-memory-finance.adapters.ts";
import { PayablesValidationError } from "../../domain/entities/obligation.ts";
import {
  CancelObligationUseCase,
  CreateCommitmentUseCase,
  DismissSuggestionUseCase,
  LinkInvoiceToObligationUseCase,
  ListPayablesUseCase,
  RegisterBatchPaymentUseCase,
  SetInvoiceDueDateUseCase,
} from "./payables.use-cases.ts";

const TODAY = "2026-12-04";

// Fakes das portas de saída: o servidor em memória com os dados fictícios do protótipo.
function setup() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  const api = new InMemoryInvoiceApiAdapter(store);
  const payables = new InMemoryPayablesAdapter(store);
  const today = () => TODAY;
  return {
    store,
    list: new ListPayablesUseCase(api, payables, today),
    pay: new RegisterBatchPaymentUseCase(api, payables, today),
    create: new CreateCommitmentUseCase(payables),
    cancel: new CancelObligationUseCase(payables, today),
    link: new LinkInvoiceToObligationUseCase(payables),
    dismiss: new DismissSuggestionUseCase(payables),
    setDue: new SetInvoiceDueDateUseCase(payables),
  };
}

const find = async (s: ReturnType<typeof setup>, key: string) => (await s.list.execute()).items.find((i) => i.key === key);

describe("A pagar — use cases", () => {
  it("lista faturas confirmadas, ocorrências e créditos; faturas por rever ficam de fora", async () => {
    const view = await setup().list.execute();
    const keys = view.items.map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(["invoice:inv-c10", "credit_note:inv-c9", "occurrence:occ-renda-12", "commitment:cmt-caucao"]));
    expect(keys).not.toContain("invoice:inv-r1");
    expect(view.today).toBe(TODAY);
    expect(view.statementsCoverUntil).toBe("2026-11-30");
    expect(view.items.find((i) => i.key === "occurrence:occ-net-12")?.state.kind).toBe("paid_pending_bank");
  });

  it("pagamento com nota de crédito: a fatura fica paga, a nota fica aplicada e sai só o líquido", async () => {
    const s = setup();
    const plan = await s.pay.execute({ lines: [{ kind: "invoice", sourceId: "inv-c10", amountCents: 15_320 }], creditNoteIds: ["inv-c9"], method: "company_account", date: TODAY, mode: "single" });
    expect(plan.netCents).toBe(10_760);
    expect((await find(s, "invoice:inv-c10"))?.state).toEqual({ kind: "paid_pending_bank", paidOn: TODAY });
    expect(await find(s, "credit_note:inv-c9")).toBeUndefined();
    const inv = s.store.invoices.find((i) => i.id === "inv-c10")!;
    expect(inv.creditAppliedCents).toBe(4_560);
    expect(inv.manualPayment).toMatchObject({ method: "company_account", date: TODAY, transferId: expect.any(String) });
    expect(inv.manualPayment?.amountCents).toBeUndefined(); // fecha o que faltava
    expect(inv.history.map((h) => h.label).join(" | ")).toContain("Compensada por nota de crédito");
  });

  it("pagamento parcial deixa o resto em dívida", async () => {
    const s = setup();
    await s.pay.execute({ lines: [{ kind: "occurrence", sourceId: "occ-renda-12", amountCents: 80_000 }], creditNoteIds: [], method: "off_bank", date: TODAY, mode: "each" });
    expect(await find(s, "occurrence:occ-renda-12")).toMatchObject({ openCents: 100_000, state: { kind: "partially_paid" } });
  });

  it("recusa pagar mais do que falta, com a razão", async () => {
    const s = setup();
    const p = s.pay.execute({ lines: [{ kind: "invoice", sourceId: "inv-c10", amountCents: 99_999 }], creditNoteIds: [], method: "company_account", date: TODAY, mode: "each" });
    await expect(p).rejects.toBeInstanceOf(PayablesValidationError);
    await expect(p).rejects.toMatchObject({ reasons: ["FT 2026A/4105: não se pode pagar mais do que falta."] });
  });

  it("novo compromisso aparece; cancela-se enquanto nada foi pago", async () => {
    const s = setup();
    const id = await s.create.execute({ supplierId: null, payeeName: "  Câmara Municipal ", amountCents: 12_000, dueDate: "2026-12-30", categoryId: "cat-renda", documentName: null });
    expect(await find(s, `commitment:${id}`)).toMatchObject({ payeeName: "Câmara Municipal", reference: "Compromisso", openCents: 12_000 });
    await s.cancel.execute(id);
    expect(await find(s, `commitment:${id}`)).toBeUndefined();
    await expect(s.create.execute({ supplierId: null, payeeName: "", amountCents: 0, dueDate: null, categoryId: null, documentName: null })).rejects.toBeInstanceOf(PayablesValidationError);
  });

  it("não cancela uma obrigação já paga", async () => {
    await expect(setup().cancel.execute("occ-net-12")).rejects.toMatchObject({ reasons: ["Já tem pagamentos — não pode ser cancelado."] });
  });

  it("associar a fatura sugerida: a ocorrência sai, a fatura conta (nunca a dobrar)", async () => {
    const s = setup();
    expect((await find(s, "occurrence:occ-agua-11"))?.suggestedInvoiceIds).toEqual(["inv-c4"]);
    await s.link.execute("occ-agua-11", "inv-c4");
    expect(await find(s, "occurrence:occ-agua-11")).toBeUndefined();
    expect(s.store.invoices.find((i) => i.id === "inv-c4")!.history.at(-1)?.label).toBe("Associada à recorrência «Água» (2026-11)");
  });

  it("«Não é esta» tira a sugestão", async () => {
    const s = setup();
    await s.dismiss.execute("occ-agua-11", "inv-c4");
    expect((await find(s, "occurrence:occ-agua-11"))?.suggestedInvoiceIds).toEqual([]);
  });

  it("definir vencimento valida a data", async () => {
    const s = setup();
    await expect(s.setDue.execute("inv-c10", "31/12/2026")).rejects.toBeInstanceOf(PayablesValidationError);
    await s.setDue.execute("inv-c10", "2026-12-31");
    expect((await find(s, "invoice:inv-c10"))?.dueDate).toBe("2026-12-31");
  });
});
