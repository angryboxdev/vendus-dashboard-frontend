import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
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

describe("Calendário de pagamentos (três protótipos)", () => {
  beforeEach(() => sessionStorage.clear());

  it("«Lista | Calendário» em A pagar: faixa de atrasadas, resumo e os três desenhos", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Calendário" }));
    expect(screen.getByLabelText("Em atraso")).toBeTruthy();
    expect(screen.getByLabelText("Resumo do período")).toBeTruthy();
    expect(screen.getByLabelText("Calendário em grelha")).toBeTruthy();

    await userEvent.click(screen.getByRole("radio", { name: "B · Fluxo de caixa" }));
    expect(screen.getByLabelText("Saldo previsto")).toBeTruthy();
    expect(screen.getByLabelText("Agenda de pagamentos")).toBeTruthy();

    await userEvent.click(screen.getByRole("radio", { name: "C · Mapa + semana" }));
    expect(screen.getByLabelText("Mapa do mês")).toBeTruthy();
    expect(screen.getByLabelText("Semana")).toBeTruthy();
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
