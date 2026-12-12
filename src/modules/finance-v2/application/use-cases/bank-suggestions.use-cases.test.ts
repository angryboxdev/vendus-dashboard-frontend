import { describe, expect, it } from "vitest";
import { InMemoryBankSuggestionsAdapter, InMemoryFinanceStore, InMemoryInvoiceApiAdapter } from "../../adapters/out/in-memory-finance.adapters.ts";
import { BankSuggestionNotAllowedError, showsBankSuggestions } from "../../domain/services/bank-suggestions.ts";
import { paymentStateOf } from "../../domain/services/invoice-sheet.ts";
import { ConfirmBankSuggestionUseCase, GetBankSuggestionsUseCase, GetPendingBankConfirmationsUseCase } from "./bank-suggestions.use-cases.ts";

const TODAY = "2026-12-04";

function setup() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  const api = new InMemoryInvoiceApiAdapter(store);
  const bank = new InMemoryBankSuggestionsAdapter(store, () => TODAY);
  return { store, get: new GetBankSuggestionsUseCase(api, bank, () => TODAY), confirm: new ConfirmBankSuggestionUseCase(api, bank, () => TODAY) };
}

describe("Possíveis pagamentos no banco (B8)", () => {
  it("só nas faturas com mais de 30 dias de atraso", () => {
    const { store } = setup();
    const byId = (id: string) => store.invoices.find((i) => i.id === id)!;
    expect(showsBankSuggestions(byId("inv-o4"), TODAY)).toBe(true); // venceu a 20/10
    expect(showsBankSuggestions(byId("inv-c4"), TODAY)).toBe(false); // em atraso há 16 dias
    expect(showsBankSuggestions(byId("inv-o4"), "2026-11-19")).toBe(false); // há 30 dias: ainda não
  });

  it("níveis: nome + valor, valor e data próxima, só o valor; ignora as não elegíveis", async () => {
    const r = await setup().get.execute(["inv-o4", "inv-c4", "inv-c5"]);
    expect(Object.keys(r)).toEqual(["inv-o4"]);
    expect(r["inv-o4"]!.map((s) => [s.movementId, s.tier])).toEqual([["mov-f1", 1], ["mov-f2", 2], ["mov-f3", 3]]);
  });

  it("confirmar concilia: a fatura fica paga e o movimento deixa de ser sugerido", async () => {
    const s = setup();
    const [first] = (await s.get.execute(["inv-o4"]))["inv-o4"]!;
    await s.confirm.execute("inv-o4", first!);
    const inv = s.store.invoices.find((i) => i.id === "inv-o4")!;
    expect(paymentStateOf(inv, TODAY).kind).toBe("paid_confirmed");
    expect(inv.bankMovements.at(-1)).toMatchObject({ description: "TRF EMBALAMAIS LDA", amountCents: 23_370 });
    expect(s.store.freeMovements.some((m) => m.id === "mov-f1")).toBe(false);
    // Já paga: deixa de ser elegível, nada mais a sugerir nem a confirmar.
    expect(await s.get.execute(["inv-o4"])).toEqual({});
    await expect(s.confirm.execute("inv-o4", first!)).rejects.toBeInstanceOf(BankSuggestionNotAllowedError);
  });

  it("recusa confirmar numa fatura fora da regra dos 30 dias", async () => {
    const s = setup();
    await expect(s.confirm.execute("inv-c4", { movementId: "mov-f4", date: "2026-11-12", description: "X", amountCents: 12_840, tier: 3, confidence: 0.6 })).rejects.toBeInstanceOf(BankSuggestionNotAllowedError);
  });
});

describe("A confirmar no banco (F4, D3/D4)", () => {
  function paidByHand() {
    const s = setup();
    const bank = new InMemoryBankSuggestionsAdapter(s.store, () => TODAY);
    s.store.invoices = s.store.invoices.map((i) => (i.id === "inv-o4" ? { ...i, manualPayment: { method: "company_account" as const, date: "2026-12-02" } } : i));
    return { ...s, pending: new GetPendingBankConfirmationsUseCase(bank) };
  }

  it("a fatura paga à mão pela conta da empresa recebe sugestões e confirma-se pelo movimento", async () => {
    const s = paidByHand();
    const inv = () => s.store.invoices.find((i) => i.id === "inv-o4")!;
    expect(paymentStateOf(inv(), TODAY).kind).toBe("paid_pending_bank");
    expect(showsBankSuggestions(inv(), TODAY)).toBe(true);
    const [item] = await s.pending.execute();
    expect(item).toMatchObject({ invoiceId: "inv-o4", paidAt: "2026-12-02", state: "movement_found" });
    await s.confirm.execute("inv-o4", item!.suggestions[0]!);
    expect(paymentStateOf(inv(), TODAY).kind).toBe("paid_confirmed");
    expect(await s.pending.execute()).toEqual([]);
  });

  it("sem movimento: avisa só quando o extrato cobre o pagamento e os 5 dias seguintes", async () => {
    const s = paidByHand();
    s.store.freeMovements = [];
    s.store.statementsCoverUntil = "2026-12-06";
    expect((await s.pending.execute())[0]?.state).toBe("waiting_statement");
    s.store.statementsCoverUntil = "2026-12-07";
    expect((await s.pending.execute())[0]?.state).toBe("no_movement_in_statement");
  });
});

