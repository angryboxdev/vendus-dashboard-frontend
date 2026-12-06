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
    expect(screen.getByLabelText("Progresso do mês")).toHaveTextContent("0 de 5 pagas");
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

  it("«Todas»: os contratos, ativos primeiro; clicar abre a edição (fase 2)", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    const list = await screen.findByLabelText("Todas as recorrências");
    const rows = within(list).getAllByRole("button");
    expect(rows.at(-1)).toHaveTextContent("Seguro multirriscos");
    expect(rows.at(-1)).toHaveTextContent("Pausada");
    await userEvent.click(rows[0]!);
    expect(await screen.findByRole("dialog", { name: "Editar recorrência" })).toBeTruthy();
  });
});

describe("Recorrências — criar e editar no novo desenho (fase 2, 2026-12-06)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("«Nova recorrência»: diz o que falta antes de gravar; criada, aparece em «Todas»", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Nova recorrência" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("button", { name: "Criar recorrência" }));
    expect(within(drawer).getByText("Dê um nome à recorrência (ex.: «Renda da loja»).")).toBeTruthy();
    await userEvent.selectOptions(within(drawer).getByLabelText("Fornecedor"), "Águas do Concelho");
    expect(within(drawer).getByLabelText("Nome")).toHaveValue("Águas do Concelho");
    await userEvent.type(within(drawer).getByLabelText("Valor previsto (€)"), "45,90");
    await userEvent.click(within(drawer).getByRole("button", { name: "Criar recorrência" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Todas" }));
    expect((await within(await screen.findByLabelText("Todas as recorrências")).findAllByText("Águas do Concelho")).length).toBeGreaterThan(0);
  });

  it("fornecedor que já tem recorrência: avisa para não duplicar", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Nova recorrência" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.selectOptions(within(drawer).getByLabelText("Fornecedor"), "Imobiliária Central");
    expect(await within(drawer).findByText("Este fornecedor já tem uma recorrência")).toBeTruthy();
  });

  it("editar em «Todas»: pausar muda o estado", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    await userEvent.click(within(await screen.findByLabelText("Todas as recorrências")).getByText("Renda da loja"));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByLabelText("Nome")).toHaveValue("Renda da loja");
    await userEvent.click(within(drawer).getByRole("button", { name: "Pausar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const row = within(await screen.findByLabelText("Todas as recorrências")).getByText("Renda da loja").closest("button")!;
    expect(row).toHaveTextContent("Pausada");
  });

  it("salário: o fornecedor passa a colaborador (inativos escondidos) e o nome sugere-se sozinho", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Nova recorrência" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.selectOptions(within(drawer).getByLabelText("Tipo"), "payroll");
    const who = await within(drawer).findByLabelText("Colaborador");
    await within(drawer).findByRole("option", { name: "Ana Exemplo" });
    expect(within(drawer).queryByRole("option", { name: /Carla Antiga/ })).toBeNull();
    await userEvent.selectOptions(who, "emp-1");
    expect(within(drawer).getByLabelText("Nome")).toHaveValue("Salário — Ana Exemplo");
    // Salários: o pagamento refere-se ao mês anterior.
    expect(within(drawer).getByRole("radio", { name: "Mês anterior" })).toBeChecked();
  });

  it("salário antigo («Contrato fixo» com colaborador, categoria fora da lista): ao editar, o colaborador fica", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    await userEvent.click(within(await screen.findByLabelText("Todas as recorrências")).getByText("Salário — Carla Antiga"));
    const edit = await screen.findByRole("dialog", { name: "Editar recorrência" });
    const who = await within(edit).findByLabelText("Colaborador");
    // Colaboradora inativa: aparece na mesma (é a associada), marcada «(inativo)».
    await within(edit).findByRole("option", { name: "Carla Antiga (inativo)" });
    expect(who).toHaveValue("emp-3");
    expect(within(edit).queryByLabelText("Fornecedor")).toBeNull();
  });
});

describe("Recorrências — fase 3: sugestões, avisos, salários e histórico (2026-12-06)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("sugere ajustar o previsto da eletricidade e, ao atualizar, a sugestão sai; avisa o fim da contabilidade", async () => {
    renderPage();
    const box = await screen.findByLabelText("Avisos e sugestões");
    expect(box).toHaveTextContent("Eletricidade tem vindo 15 % acima do previsto nos últimos 3 meses");
    expect(box).toHaveTextContent("690,00 €");
    expect(box).toHaveTextContent("Contabilidade termina em 27 dias (31/12/2026)");
    await userEvent.click(within(box).getByRole("button", { name: "Atualizar previsto" }));
    await vi.waitFor(() => expect(screen.getByLabelText("Avisos e sugestões")).not.toHaveTextContent("tem vindo"));
  });

  it("os salários ficam numa linha que abre os dois", async () => {
    renderPage();
    const list = await screen.findByLabelText("Pagamentos recorrentes do mês");
    const group = within(list).getByRole("button", { name: /Salários \(2\)/ });
    expect(within(list).queryByText("Salário — Ana Exemplo")).toBeNull();
    await userEvent.click(group);
    expect(within(list).getByText("Salário — Ana Exemplo")).toBeTruthy();
    expect(within(list).getByText("Salário — Bruno Fictício")).toBeTruthy();
  });

  it("a ficha mostra os pagamentos da recorrência", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("tab", { name: "Todas" }));
    await userEvent.click(within(await screen.findByLabelText("Todas as recorrências")).getByText("Renda da loja"));
    const history = await within(await screen.findByRole("dialog")).findByLabelText("Pagamentos");
    expect(await within(history).findByText("dez 26")).toBeTruthy();
    expect(within(history).getAllByText("Pago").length).toBeGreaterThan(0);
  });
});
