import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { InMemoryLoansApiAdapter } from "../out/in-memory-loans-api.adapter.ts";
import { buildLoansModule, LoansProvider } from "../../loans.module.tsx";
import { LoansPage } from "./LoansPage.tsx";

// Dados fictícios (adapter em memória).
function renderPage() {
  const api = new InMemoryLoansApiAdapter();
  render(
    <LoansProvider module={buildLoansModule(api)}>
      <LoansPage />
    </LoansProvider>,
  );
  return api;
}

describe("Empréstimos (página)", () => {
  it("lista, cartões e plano mês a mês; o gráfico só aparece ao pedir", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole("heading", { name: "Empréstimos" })).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Empréstimos" });
    expect(within(list).getByText("Empréstimo de tesouraria")).toBeInTheDocument();
    const kpis = await screen.findByLabelText("Resumo do empréstimo");
    expect(within(kpis).getByText("Dívida em falta")).toBeInTheDocument();
    expect(within(kpis).getByText("1.ª com capital")).toBeInTheDocument();
    const plan = screen.getByRole("region", { name: "Plano mês a mês" });
    expect(within(plan).getAllByText("Bate ao cêntimo")).toHaveLength(5);
    expect(screen.queryByRole("region", { name: "Gráfico das prestações" })).not.toBeInTheDocument();
    await user.click(within(plan).getByRole("button", { name: "Ver gráfico" }));
    expect(screen.getByRole("region", { name: "Gráfico das prestações" })).toBeInTheDocument();
    await user.click(within(plan).getByRole("button", { name: "Ocultar gráfico" }));
    expect(screen.queryByRole("region", { name: "Gráfico das prestações" })).not.toBeInTheDocument();
  });

  it("novo empréstimo: campos em falta assinalados, depois valida com o extrato e grava", async () => {
    const user = userEvent.setup();
    const api = renderPage();
    await screen.findByText("Empréstimo de tesouraria");
    await user.click(screen.getByRole("button", { name: /Novo empréstimo/ }));
    await user.click(await screen.findByRole("button", { name: "Preencher os campos" }));
    await user.click(screen.getByRole("button", { name: "Calcular e validar" }));
    expect(screen.getByText("Dê um nome ao empréstimo.")).toBeInTheDocument();

    const fill = async (label: string, value: string) => {
      const el = screen.getByLabelText(label);
      await user.clear(el);
      await user.type(el, value);
    };
    await fill("Nome", "Linha de investimento");
    await fill("Banco", "Banco Exemplo");
    await user.selectOptions(screen.getByLabelText("Conta onde é debitada"), "acc-1");
    await fill("Texto do débito no extrato", "COBRANCA PRESTACAO");
    await fill("Montante (€)", "65 000,00");
    await fill("TAN na contratação (%)", "4,054");
    await fill("Carência (meses)", "6");
    await fill("N.º de prestações de capital", "54");
    await fill("Data da contratação", "2026-06-22");
    await fill("Dia do vencimento", "22");
    await user.click(screen.getByRole("button", { name: "Calcular e validar" }));
    expect(await screen.findByText("O plano bate com o extrato")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Gravar empréstimo" }));
    expect(api.created).toEqual([expect.objectContaining({ name: "Linha de investimento", debitDescription: "COBRANCA PRESTACAO", terms: expect.objectContaining({ principalCents: 6_500_000, firstDueDate: "2026-07-22" }) })]);
    expect(await screen.findByText("Linha de investimento")).toBeInTheDocument();
  });
});
