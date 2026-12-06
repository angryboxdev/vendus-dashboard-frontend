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
    // Em dezembro não há atrasados de dezembro: a faixa só lembra os de antes.
    expect(screen.getByText(/Nada em atraso neste período · \+ \d+ de antes/)).toBeTruthy();
    expect(screen.getByLabelText("Resumo do período")).toBeTruthy();
    const grid = screen.getByLabelText("Calendário em grelha");
    await userEvent.click(within(grid).getAllByRole("button", { name: "Dia 8" }).at(-1)!);
    const panel = screen.getByLabelText(/^Dia \d{2}\/12\/2026$/);
    expect(within(panel).getByText("Imobiliária Central")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pagar tudo deste dia" })).toBeTruthy();
    // Feriado na grelha (bandeirinha com o nome) e no painel do dia (8 de dezembro, nos dados fictícios).
    expect(await within(grid).findByTitle("Feriado: Imaculada Conceição")).toBeTruthy();
    expect(within(panel).getByText(/Feriado: Imaculada Conceição/)).toBeTruthy();
    // Sem saldo previsto (2026-12-06): nem no resumo, nem nas células, nem no painel, nem o limite.
    expect(screen.queryByText(/saldo/i)).toBeNull();
    expect(screen.queryByLabelText("Limite do saldo")).toBeNull();
  });

  it("a faixa «Em atraso» abre a lista com seleção para pagar em lote", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Calendário" }));
    await userEvent.click(screen.getByRole("button", { name: "Anterior" }));
    const band = screen.getByLabelText("Em atraso");
    await userEvent.click(within(band).getByRole("button", { expanded: false }));
    const boxes = within(band).getAllByRole("checkbox");
    await userEvent.click(boxes[0]!);
    expect(screen.getByRole("button", { name: "Registar pagamento" })).toBeTruthy();
  });
});

describe("Calendário: atrasados pelo nome e dias pagos (2026-12-06)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("novembro: atrasados pelo nome no dia, faixa com o dia de cada um, ✓ nos dias pagos que abrem a lista dos pagos", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Calendário" }));
    await userEvent.click(screen.getByRole("button", { name: "Anterior" }));
    const grid = screen.getByLabelText("Calendário em grelha");
    expect(within(grid).getAllByTitle(/^Em atraso · /).length).toBeGreaterThan(0);
    const band = screen.getByLabelText("Em atraso");
    await userEvent.click(within(band).getByRole("button", { expanded: false }));
    expect(within(band).getAllByTitle(/^Vencimento: \d{2}\/11\/2026$/).length).toBeGreaterThan(0);
    const paidMarks = within(grid).getAllByTitle("Todos os pagamentos deste dia estão pagos");
    expect(paidMarks.length).toBeGreaterThan(0);
    await userEvent.click(paidMarks[0]!.closest("[role=button]")!);
    const panel = screen.getByLabelText(/^Dia \d{2}\/11\/2026$/);
    expect(within(panel).getByText(/^Tudo pago · /)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /^Esconder / })).toBeTruthy();
  });
});
