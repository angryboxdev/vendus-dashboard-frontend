import type { ReactElement } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BankStatementsProvider } from "../../../bank-statements.module.tsx";
import { BankAccountsProvider } from "../../../../bank-accounts/bank-accounts.module.tsx";
import { MonthPage } from "./MonthPage.tsx";
import { AccountPage } from "./AccountPage.tsx";

// Dados fictícios (Conciliação V4, 2026-12-06).
const mov = (id: string, amount: number, desc: string, o: Record<string, unknown> = {}) => ({
  id, bookingDate: "2026-11-03", valueDate: "2026-11-03", description: desc, normalizedDescription: desc, amount, balanceAfter: 0, currency: "EUR", movementType: "debit",
  reconciliationStatus: "saida_nao_justificada", justificationType: null, riskLevel: "low", requiresDocument: false, documentUrl: null, matchedEntityType: null, matchedEntityId: null,
  confidenceScore: null, notes: null, isResolved: false, costCenterGroupId: null, costCenterCategoryId: null, supplierId: null, vatRate: null, vatIncluded: null, entityLinks: [], reconciliationAmountDiff: null, ...o,
});
const days = [{ date: "2026-11-03", totalDebitCents: 0, totalCreditCents: 0, totalMovements: 3, reconciledCount: 0, movements: [
  mov("m-safe", 64_015, "TRF GROSSISTA"), mov("m-prob", 51_870, "TRF GROSSISTA 2"), mov("m-occ", 14_883, "DD SEGURANCA"),
] }];
const suggestions = {
  entityMatches: [
    { movementId: "m-safe", entityType: "invoice", entityId: "inv-1", entityLabel: "FT 0518", amountCents: 64_015, openBalanceCents: 64_015, supplierId: "s1", confidence: 0.96 },
    { movementId: "m-prob", entityType: "invoice", entityId: "inv-2", entityLabel: "FT 0540", amountCents: 51_870, openBalanceCents: 51_870, supplierId: "s1", confidence: 0.8 },
  ],
  occurrenceMatches: [{ movementId: "m-occ", occurrenceId: "occ-1", recurrenceName: "Segurança", supplierName: "Segurança", period: "2026-11", amountCents: 14_883, supplierId: null, costCenterGroupId: null, costCenterCategoryId: null, vatRate: null, vatIncluded: null, confidence: 0.93 }],
  repeatJustifications: [],
};

function setup(path: string, element: ReactElement, route: string, extra: Record<string, unknown> = {}) {
  const api = {
    getAccountMonthDetail: vi.fn(async () => days),
    getMonthlySuggestions: vi.fn(async () => suggestions),
    reconcileMovement: vi.fn(async () => ({})),
    classifyMovement: vi.fn(async () => ({})),
    closeStatement: vi.fn(async () => undefined),
    listStatements: vi.fn(async () => []),
    getAccountCalendar: vi.fn(async () => []),
    ...extra,
  };
  const accounts = { getAccount: vi.fn(async () => ({ id: "a1", nickname: "Conta à ordem" })), getBank: vi.fn(async () => ({ id: "b1", name: "Banco Exemplo" })) };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BankAccountsProvider module={{ api: accounts } as never}>
        <BankStatementsProvider module={{ api } as never}>
          <MemoryRouter initialEntries={[path]}>
            <Routes><Route path={route} element={element} /></Routes>
          </MemoryRouter>
        </BankStatementsProvider>
      </BankAccountsProvider>
    </QueryClientProvider>,
  );
  return api;
}

describe("Conciliação V4 — mês (2026-12-06)", () => {
  it("«Confirmar» aplica com um clique só a segura, com o mesmo pedido do painel; a provável abre o painel", async () => {
    const api = setup("/x/b1/a1/2026/11", <MonthPage />, "/x/:bankId/:accountId/:year/:month");
    const list = await screen.findByLabelText("Movimentos do mês");
    const safeRow = (await within(list).findByText("TRF GROSSISTA")).closest("[style]") as HTMLElement;
    await userEvent.click(within(safeRow).getByRole("button", { name: "Confirmar" }));
    expect(api.reconcileMovement).toHaveBeenCalledWith("m-safe", [{ entityType: "invoice", entityId: "inv-1", allocatedAmountCents: 64_015, supplierId: "s1" }]);

    const probRow = within(list).getByText("TRF GROSSISTA 2").closest("[style]") as HTMLElement;
    // A provável (80 %) não grava: o botão é «Rever…» e abre o painel preenchido (o painel precisa da app toda montada).
    expect(within(probRow).getByRole("button", { name: "Rever…" })).toHaveAttribute("title", "Abre o painel preenchido para rever: FT 0540");
    expect(within(probRow).queryByRole("button", { name: "Confirmar" })).toBeNull();
    expect(api.reconcileMovement).toHaveBeenCalledTimes(1);
  });

  it("«Confirmar as seguras» confirma a fatura e a recorrência seguras (não a provável)", async () => {
    const api = setup("/x/b1/a1/2026/11", <MonthPage />, "/x/:bankId/:accountId/:year/:month");
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar as seguras (2)" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirmar" }));
    await vi.waitFor(() => expect(api.classifyMovement).toHaveBeenCalledWith("m-occ", expect.objectContaining({ justificationType: "contrato_recorrencia", matchedEntityId: "occ-1" })));
    expect(api.reconcileMovement).toHaveBeenCalledTimes(1);
    expect(api.reconcileMovement).toHaveBeenCalledWith("m-safe", expect.anything());
  });
});

describe("Conciliação V4 — blocos por dia (2026-12-06)", () => {
  it("os movimentos do mesmo dia ficam juntos; cada dia é um bloco", async () => {
    const twoDays = [
      { ...days[0]!, date: "2026-11-02", movements: [mov("a", 100, "A", { bookingDate: "2026-11-02" }), mov("b", 200, "B", { bookingDate: "2026-11-02" })] },
      { ...days[0]!, date: "2026-11-03", movements: [mov("c", 300, "C", { bookingDate: "2026-11-03" })] },
    ];
    setup("/x/b1/a1/2026/11", <MonthPage />, "/x/:bankId/:accountId/:year/:month", { getAccountMonthDetail: vi.fn(async () => twoDays), getMonthlySuggestions: vi.fn(async () => ({ entityMatches: [], occurrenceMatches: [], repeatJustifications: [] })) });
    const list = await screen.findByLabelText("Movimentos do mês");
    const day2 = await within(list).findByRole("group", { name: "Dia 2" });
    expect(within(day2).getByText("A")).toBeTruthy();
    expect(within(day2).getByText("B")).toBeTruthy();
    expect(within(within(list).getByRole("group", { name: "Dia 3" })).getByText("C")).toBeTruthy();
  });
});

describe("Conciliação V4 — conta (2026-12-06)", () => {
  it("«Fechar mês» fecha só os extratos que terminam no mês; «Continuar» nos meses por conciliar", async () => {
    const month = (m: number, rec: number, reconcilable = 10) => ({ year: 2026, month: m, statementImported: true, status: rec === reconcilable ? "reconciled" : "partial", totalMovements: 20, reconcilableMovements: reconcilable, reconciledMovements: rec, reconciledPercent: null, inflowCents: 100, outflowCents: 50, netCents: 50, openingBalanceCents: null, closingBalanceCents: null });
    const st = (id: string, start: string, end: string, status = "in_review") => ({ id, bankAccountId: "a1", bankName: "B", accountNumber: "1", periodStart: start, periodEnd: end, currency: "EUR", sourceType: "pdf", importedMovementsCount: 1, openingBalance: 0, closingBalance: 100, calculatedClosingBalance: 100, balanceDifference: 0, reconciliationProgress: 0, status, createdAt: "2026-12-01T00:00:00Z" });
    const api = setup("/x/b1/a1", <AccountPage />, "/x/:bankId/:accountId", {
      getAccountCalendar: vi.fn(async () => [month(10, 10), month(11, 4)]),
      listStatements: vi.fn(async () => [st("s-out", "2026-10-01", "2026-10-31"), st("s-nov", "2026-11-01", "2026-11-30")]),
    });
    const months = await screen.findByLabelText("Meses");
    const oct = (await within(months).findByText("Outubro")).closest("[style]") as HTMLElement;
    await userEvent.click(within(oct).getByRole("button", { name: "Fechar mês" }));
    await vi.waitFor(() => expect(api.closeStatement).toHaveBeenCalledWith("s-out"));
    expect(api.closeStatement).toHaveBeenCalledTimes(1);
    const nov = within(months).getByText("Novembro").closest("[style]") as HTMLElement;
    expect(within(nov).getByRole("button", { name: "Continuar" })).toBeTruthy();
    expect(within(nov).getByText("6 por conciliar")).toBeTruthy();
  });
});
