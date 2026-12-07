import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BankStatementsProvider } from "../../../bank-statements.module.tsx";
import { BankAccountsProvider } from "../../../../bank-accounts/bank-accounts.module.tsx";
import { MonthPage } from "./MonthPage.tsx";

// O painel real precisa da app toda; aqui só interessa o comportamento da página: um painel simples que
// deixa marcar «alterações por gravar».
vi.mock("../ClassifyDrawer.tsx", () => ({
  ClassifyDrawer: (p: { movement: { description: string }; onDirtyChange?: (d: boolean) => void }) => (
    <div>
      <p>Painel de {p.movement.description}</p>
      <button type="button" onClick={() => p.onDirtyChange?.(true)}>Escrever uma nota</button>
    </div>
  ),
}));

// Dados fictícios.
const mov = (id: string, desc: string) => ({
  id, bookingDate: "2026-11-03", valueDate: "2026-11-03", description: desc, normalizedDescription: desc, amount: 1_000, balanceAfter: 0, currency: "EUR", movementType: "debit",
  reconciliationStatus: "saida_nao_justificada", justificationType: null, riskLevel: "low", requiresDocument: false, documentUrl: null, matchedEntityType: null, matchedEntityId: null,
  confidenceScore: null, notes: null, isResolved: false, costCenterGroupId: null, costCenterCategoryId: null, supplierId: null, vatRate: null, vatIncluded: null, entityLinks: [], reconciliationAmountDiff: null,
});

function setup() {
  const api = {
    getAccountMonthDetail: vi.fn(async () => [{ date: "2026-11-03", totalDebitCents: 0, totalCreditCents: 0, totalMovements: 2, reconciledCount: 0, movements: [mov("m1", "COMPRA LOJA EXEMPLO"), mov("m2", "COMPRA OUTRA LOJA")] }]),
    getMonthlySuggestions: vi.fn(async () => ({ entityMatches: [], occurrenceMatches: [], repeatJustifications: [] })),
    listStatements: vi.fn(async () => []),
    getAccountCalendar: vi.fn(async () => []),
  };
  const accounts = { getAccount: vi.fn(async () => ({ id: "a1", nickname: "Conta à ordem" })), getBank: vi.fn(async () => ({ id: "b1", name: "Banco Exemplo" })) };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BankAccountsProvider module={{ api: accounts } as never}>
        <BankStatementsProvider module={{ api } as never}>
          <MemoryRouter initialEntries={["/x/b1/a1/2026/11"]}>
            <Routes><Route path="/x/:bankId/:accountId/:year/:month" element={<MonthPage />} /></Routes>
          </MemoryRouter>
        </BankStatementsProvider>
      </BankAccountsProvider>
    </QueryClientProvider>,
  );
}

describe("Conciliação — painel ao lado da lista (2026-12-07)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a linha sai do ecrã → o painel fecha sozinho; com alterações por gravar fica e mostra «↑ Ir para a linha»", async () => {
    // Ecrã largo (painel ao lado) e um IntersectionObserver controlado pelo teste.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    const observers: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { observers.push(cb); }
      observe() {}
      disconnect() {}
    });
    const user = userEvent.setup();
    setup();
    await within(await screen.findByLabelText("Movimentos do mês")).findByText("COMPRA LOJA EXEMPLO");
    // Com o painel aberto a lista muda de contentor: procurar sempre de novo.
    const row = () => within(screen.getByLabelText("Movimentos do mês")).getByText("COMPRA LOJA EXEMPLO").closest("[data-movement-row]") as HTMLElement;

    await user.click(row());
    expect(await screen.findByText("Painel de COMPRA LOJA EXEMPLO")).toBeInTheDocument();
    expect(row()).toHaveAttribute("aria-current", "true");
    const listWithPanel = screen.getByLabelText("Movimentos do mês");
    act(() => observers.at(-1)!([{ isIntersecting: false }]));
    expect(screen.queryByText("Painel de COMPRA LOJA EXEMPLO")).not.toBeInTheDocument();
    // A coluna do painel fica reservada: a lista não muda de lugar nem de largura.
    expect(screen.getByLabelText("Movimentos do mês")).toBe(listWithPanel);

    await user.click(row());
    await user.click(await screen.findByRole("button", { name: "Escrever uma nota" }));
    act(() => observers.at(-1)!([{ isIntersecting: false }]));
    expect(screen.getByText("Painel de COMPRA LOJA EXEMPLO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ir para a linha/ })).toBeInTheDocument();
    act(() => observers.at(-1)!([{ isIntersecting: true }]));
    expect(screen.queryByRole("button", { name: /Ir para a linha/ })).not.toBeInTheDocument();
  });
});
