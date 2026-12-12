import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { BankSuggestions } from "./BankSuggestions.tsx";

const TODAY = "2026-12-04";

function renderFor(id: string, prepare: (store: InMemoryFinanceStore) => void = () => {}) {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  prepare(store);
  const invoice = store.invoices.find((i) => i.id === id)!;
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <BankSuggestions invoice={invoice} today={TODAY} />
    </FinanceV2Provider>,
  );
  return store;
}

describe("BankSuggestions na ficha da fatura", () => {
  it("mostra os movimentos e só concilia depois da segunda confirmação", async () => {
    const store = renderFor("inv-o4");
    const block = await screen.findByLabelText("Possíveis pagamentos no banco");
    expect(within(block).getByText("TRF EMBALAMAIS LDA")).toBeTruthy();
    expect(within(block).getByText("Só o valor — confirme com cuidado")).toBeTruthy();

    await userEvent.click(within(block).getAllByRole("button", { name: "É este" })[0]!);
    expect(store.invoices.find((i) => i.id === "inv-o4")!.bankMatchedCents).toBe(0);
    await userEvent.click(within(block).getByRole("button", { name: "Conciliar" }));
    expect(store.invoices.find((i) => i.id === "inv-o4")!.bankMatchedCents).toBe(23_370);
  });

  it("não aparece em faturas com menos de 30 dias de atraso", () => {
    renderFor("inv-c4");
    expect(screen.queryByLabelText("Possíveis pagamentos no banco")).toBeNull();
  });

  it("a confirmar no banco: «Confirmar» com 1 clique (nunca sozinho)", async () => {
    const store = renderFor("inv-o4", (st) => {
      st.invoices = st.invoices.map((i) => (i.id === "inv-o4" ? { ...i, manualPayment: { method: "company_account" as const, date: "2026-12-02" } } : i));
    });
    const block = await screen.findByLabelText("Possíveis pagamentos no banco");
    expect(within(block).getByText("Confirmar o pagamento no banco")).toBeTruthy();
    expect(store.invoices.find((i) => i.id === "inv-o4")!.bankMatchedCents).toBe(0);
    await userEvent.click(within(block).getAllByRole("button", { name: "Confirmar" })[0]!);
    expect(store.invoices.find((i) => i.id === "inv-o4")!.bankMatchedCents).toBe(23_370);
  });

  it("a confirmar no banco, extrato já chegou sem o movimento: avisa", async () => {
    renderFor("inv-o4", (st) => {
      st.invoices = st.invoices.map((i) => (i.id === "inv-o4" ? { ...i, manualPayment: { method: "company_account" as const, date: "2026-12-02" } } : i));
      st.freeMovements = [];
      st.statementsCoverUntil = "2026-12-31";
    });
    expect(await screen.findByText("O extrato chegou sem este pagamento")).toBeTruthy();
  });
});

