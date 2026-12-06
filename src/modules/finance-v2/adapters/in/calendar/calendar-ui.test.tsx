import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryFinanceStore } from "../../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../../finance-v2.module.tsx";
import { PayablesPage } from "../PayablesPage.tsx";
import { PAYABLES_PATH } from "../routes.ts";

function renderPage() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <MemoryRouter initialEntries={[PAYABLES_PATH]}>
        <Routes>
          <Route path={PAYABLES_PATH} element={<PayablesPage />} />
        </Routes>
      </MemoryRouter>
    </FinanceV2Provider>,
  );
}

describe("Calendário de pagamentos", () => {
  // Os dados fictícios são de dezembro de 2026: o «hoje» fica fixo (só a data; os temporizadores são reais).
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("«Lista | Calendário» em A pagar: faixa de atrasadas, resumo e a grelha; o dia abre o painel", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Calendário" }));
    expect(screen.getByLabelText("Em atraso")).toBeTruthy();
    expect(screen.getByLabelText("Resumo do período")).toBeTruthy();
    const grid = screen.getByLabelText("Calendário em grelha");
    await userEvent.click(within(grid).getAllByRole("button", { name: "Dia 8" }).at(-1)!);
    const panel = screen.getByLabelText(/^Dia \d{2}\/12\/2026$/);
    expect(within(panel).getByText("Imobiliária Central")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pagar tudo deste dia" })).toBeTruthy();
    // Sem saldo previsto (2026-12-06): nem no resumo, nem nas células, nem no painel, nem o limite.
    expect(screen.queryByText(/saldo/i)).toBeNull();
    expect(screen.queryByLabelText("Limite do saldo")).toBeNull();
  });

  it("a faixa «Em atraso» abre a lista com seleção para pagar em lote", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Calendário" }));
    const band = screen.getByLabelText("Em atraso");
    await userEvent.click(within(band).getByRole("button", { expanded: false }));
    const boxes = within(band).getAllByRole("checkbox");
    await userEvent.click(boxes[0]!);
    expect(screen.getByRole("button", { name: "Registar pagamento" })).toBeTruthy();
  });
});
