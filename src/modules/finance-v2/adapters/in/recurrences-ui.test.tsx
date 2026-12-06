import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryFinanceStore } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { RecurrencesPage } from "./RecurrencesPage.tsx";

// Dados fictícios (dezembro de 2026).
function renderPage() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <MemoryRouter initialEntries={["/financial/recurrences"]}>
        <Routes>
          <Route path="/financial/recurrences" element={<RecurrencesPage />} />
          <Route path="/financial/recurrences/:id" element={<p>Detalhe antigo</p>} />
        </Routes>
      </MemoryRouter>
    </FinanceV2Provider>,
  );
}

describe("Recorrências no novo desenho — fase 1 (2026-12-06)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("«Este mês»: as do mês por dia, com o progresso", async () => {
    renderPage();
    const list = await screen.findByLabelText("Pagamentos recorrentes do mês");
    expect(within(list).getByText("Renda da loja")).toBeTruthy();
    expect(within(list).getByText("Eletricidade")).toBeTruthy();
    expect(screen.getByLabelText("Progresso do mês")).toHaveTextContent("0 de 3 pagas");
  });

  it("novembro: a fatura da eletricidade chegou → «Associar» com um clique; a linha passa a ter a fatura", async () => {
    renderPage();
    await screen.findByLabelText("Pagamentos recorrentes do mês");
    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(await screen.findByText(/Chegou a/)).toHaveTextContent("FT EE/2026/109877");
    await userEvent.click(screen.getByRole("button", { name: "Associar" }));
    // Venceu a 10/11: continua «Em atraso», agora com a fatura associada.
    expect(await screen.findByText("fatura associada")).toBeTruthy();
    expect(screen.queryByText(/Chegou a/)).toBeNull();
  });

  it("«Todas»: os contratos, ativos primeiro; clicar abre o detalhe (página anterior)", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    const list = await screen.findByLabelText("Todas as recorrências");
    const rows = within(list).getAllByRole("button");
    expect(rows.at(-1)).toHaveTextContent("Seguro multirriscos");
    expect(rows.at(-1)).toHaveTextContent("Pausada");
    await userEvent.click(rows[0]!);
    expect(await screen.findByText("Detalhe antigo")).toBeTruthy();
  });
});
