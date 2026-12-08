import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryFinanceStore } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { InMemoryLoansApiAdapter } from "../../../loans/adapters/out/in-memory-loans-api.adapter.ts";
import { buildLoansModule, LoansProvider } from "../../../loans/loans.module.tsx";
import { RecurrencesPage } from "./RecurrencesPage.tsx";

// Dados fictícios: a recorrência «Renda da loja» faz de prestação de um empréstimo, só para o teste.
function renderPage() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <LoansProvider module={buildLoansModule(new InMemoryLoansApiAdapter({ recurrenceId: "rec-renda" }))}>
        <MemoryRouter initialEntries={["/financial/recurrences"]}>
          <Routes>
            <Route path="/financial/recurrences" element={<RecurrencesPage />} />
          </Routes>
        </MemoryRouter>
      </LoansProvider>
    </FinanceV2Provider>,
  );
}

describe("Empréstimos dentro das Recorrências", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("«Todas»: a recorrência do empréstimo tem a etiqueta e abre o plano; «‹ Recorrências» volta", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    const all = await screen.findByLabelText("Todas as recorrências");
    const row = (await within(all).findByText("Empréstimo")).closest("button")!;
    expect(within(row).getByText("Renda da loja")).toBeInTheDocument();
    await userEvent.click(row);
    expect(await screen.findByRole("heading", { name: "Empréstimo de tesouraria" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Plano mês a mês" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "‹ Recorrências" }));
    expect(await screen.findByRole("heading", { name: "Recorrências" })).toBeInTheDocument();
  });

  it("«Nova recorrência» oferece a recorrência normal ou um empréstimo a partir do contrato", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Nova recorrência" }));
    const menu = await screen.findByRole("menu", { name: "Nova recorrência" });
    await userEvent.click(within(menu).getByText("Empréstimo (a partir do contrato)"));
    expect(await screen.findByRole("button", { name: "Preencher os campos" })).toBeInTheDocument();
  });
});
