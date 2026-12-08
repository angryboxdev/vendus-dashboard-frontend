import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CashFlowProvider, type CashFlowModule } from "../../cash-flow.module.tsx";
import type { DreReport, DreRestaurantSales } from "../../domain/entities/dre.ts";
import { sampleDre, sampleRestaurantSales, sampleDreEntries } from "../../domain/services/dre-fixtures.ts";
import { sampleParameters, sampleReconciliation } from "../../domain/services/sales-reconciliation-fixtures.ts";
import { sampleReport } from "../../domain/services/fixtures.ts";
import { DreView } from "./DreView.tsx";

const auth = vi.hoisted(() => ({ permissions: { "dre.statement": "MANAGE" } as Record<string, string> }));
vi.mock("../../../../contexts/AuthContext", () => ({
  useOptionalAuth: () => ({ user: { access: { portalOnly: false, isAdmin: false, permissions: auth.permissions } } }),
}));

function renderView(mod: CashFlowModule, year = 2026, month = 3) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CashFlowProvider module={mod}>
          <DreView year={year} month={month} />
        </CashFlowProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fakeModule(costs: () => Promise<DreReport> = async () => sampleDre(), sales: () => Promise<DreRestaurantSales> = async () => sampleRestaurantSales()): CashFlowModule {
  return {
    getCashFlow: { execute: async () => sampleReport() },
    getToHandle: { execute: async () => null },
    getToClassify: { execute: async () => null },
    confirmPassThrough: { execute: async () => {} },
    getDre: { execute: costs },
    getDreRestaurantSales: { execute: sales },
    getDreEntries: { execute: async () => sampleDreEntries() },
    getSalesReconciliation: { execute: async () => sampleReconciliation() },
    getDreParameters: { execute: async () => sampleParameters() },
    saveDreParameters: { execute: async () => sampleParameters() },
    saveDeliveryExtras: { execute: async () => sampleParameters() },
  };
}

const deferred = <T,>(value: T) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { run: async () => (await gate, value), release };
};

describe("DreView", () => {
  it("DRE em cascata até ao lucro líquido, com % da receita líquida e IVA", async () => {
    renderView(fakeModule());
    expect((await screen.findAllByText(/Lucro líquido da operação/)).length).toBeGreaterThan(1);
    for (const label of ["Receita bruta", "Comissões do TPA", "Receita líquida", "CMV", "Lucro bruto", "Margem de contribuição", "Pessoal", "Resultado operacional"]) {
      expect(screen.getAllByText(new RegExp(label)).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("Outros gastos pelo extrato", { exact: false })).toBeInTheDocument();
    expect((await screen.findAllByText(/3530,02/)).length).toBeGreaterThan(0); // lucro líquido
    expect(screen.getByText("Margem")).toBeInTheDocument();
    expect(screen.getByText(/481,43/)).toBeInTheDocument(); // IVA a entregar
    expect(screen.getByText("90%")).toBeInTheDocument();
  });

  it("abre o detalhe de uma linha (vendas por cartão/dinheiro, categorias)", async () => {
    renderView(fakeModule());
    await userEvent.click(await screen.findByRole("button", { name: /Vendas do restaurante/ }));
    expect(screen.getByText("Venda restaurante cartão")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Pessoal/ }));
    expect(screen.getByText("Salários")).toBeInTheDocument();
  });

  it("custos primeiro: aparecem logo e avisa que as vendas estão a carregar (mais demorado na 1.ª vez do mês)", async () => {
    const sales = deferred(sampleRestaurantSales());
    renderView(fakeModule(undefined, sales.run));
    expect(await screen.findByText("As vendas do restaurante estão a carregar")).toBeInTheDocument();
    expect(screen.getByText(/primeira vez que abre este mês/)).toBeInTheDocument();
    expect(await screen.findByText(/1200,00/)).toBeInTheDocument(); // Pessoal já à vista
    expect(screen.queryByText(/3530,02/)).toBeNull();

    sales.release();
    expect((await screen.findAllByText(/3530,02/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("As vendas do restaurante estão a carregar")).toBeNull();
  });

  it("vendas primeiro: aparecem logo mesmo com os custos ainda a carregar", async () => {
    const costs = deferred(sampleDre());
    renderView(fakeModule(costs.run));
    expect(await screen.findByText("Os custos do banco estão a carregar")).toBeInTheDocument();
    expect((await screen.findAllByText(/5000,00/)).length).toBeGreaterThan(0); // vendas do restaurante (e o saldo acumulado)
    expect(screen.queryByText(/3530,02/)).toBeNull();

    costs.release();
    expect((await screen.findAllByText(/3530,02/)).length).toBeGreaterThan(0);
  });

  it("saldo acumulado: coluna visível por omissão, recolhe e volta a mostrar com um clique", async () => {
    renderView(fakeModule());
    expect(await screen.findByLabelText(/Saldo acumulado 5000,00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recolher saldo acumulado" }));
    expect(screen.queryByLabelText(/Saldo acumulado 5000,00/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar saldo acumulado" }));
    expect(screen.getByLabelText(/Saldo acumulado 5000,00/)).toBeInTheDocument();
  });

  it("mês futuro: não pede nada", () => {
    let called = false;
    renderView(fakeModule(async () => ((called = true), sampleDre())), 2099, 1);
    expect(screen.getByText("Este mês ainda não começou")).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it("com Bancos: cada rubrica abre a lista dos seus pagamentos, por categoria, com a data da fatura", async () => {
    auth.permissions = { "dre.statement": "READ", "finance.banking": "READ" };
    renderView(fakeModule());
    await userEvent.click(await screen.findByRole("button", { name: "Ver pagamentos — Pessoal" }));
    expect(await screen.findByRole("region", { name: "Salários" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Encargos" })).toBeInTheDocument();
    expect(screen.getByText("Salários · março")).toBeInTheDocument();
    expect(screen.getByText(/Pago a 02\/04\/2026 · fatura de 31\/03\/2026/)).toBeInTheDocument();
    // só os pagamentos desta linha (o CMV não aparece)
    expect(screen.queryByText("Fornecedor Teste · FT 1")).toBeNull();
    auth.permissions = { "dre.statement": "MANAGE" };
  });

  it("faturas por pagar aparecem na lista da rubrica, sem data de pagamento", async () => {
    auth.permissions = { "dre.statement": "READ", "finance.banking": "READ" };
    renderView(fakeModule());
    await userEvent.click(await screen.findByRole("button", { name: /Ver pagamentos — CMV/ }));
    expect(await screen.findByText("Fornecedor Teste · FT 9")).toBeInTheDocument();
    expect(screen.getByText(/Por pagar · fatura de 28\/03\/2026/)).toBeInTheDocument();
    auth.permissions = { "dre.statement": "MANAGE" };
  });

  it("sem Bancos: não há botão de pagamentos", async () => {
    renderView(fakeModule());
    expect((await screen.findAllByText(/Pessoal/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Ver pagamentos/ })).toBeNull();
  });

  it("vendas do delivery: dias da Análise de Vendas, aviso «por lançar» e lançar ads e oferecidas grava e fecha", async () => {
    const saved: unknown[] = [];
    const dre = sampleDre();
    dre.revenue.salesAnalysis = { closedDays: 31, storedDays: 30 };
    dre.revenue.byPlatform = [{ ...dre.revenue.byPlatform[0]!, source: "sales_analysis" }];
    const mod = fakeModule(async () => dre);
    mod.saveDeliveryExtras = { execute: async (y, m, extras) => (saved.push([y, m, extras]), sampleParameters()) };
    renderView(mod);

    expect(await screen.findByText("Ads e mercadoria oferecida do delivery por lançar")).toBeInTheDocument();
    expect(screen.getByText(/Análise de Vendas: 30 de 31 dias/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "buscar 1 em falta" })).toHaveAttribute("href", "/analise-vendas");
    expect(screen.getByText("· por lançar")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Lançar ads e oferecidas" }));
    const ads = await screen.findAllByLabelText("Ads (marketing)");
    const offered = screen.getAllByLabelText("Mercadoria oferecida");
    await userEvent.clear(ads[0]!);
    await userEvent.type(ads[0]!, "120,50");
    await userEvent.clear(offered[1]!);
    await userEvent.type(offered[1]!, "35");
    await userEvent.click(screen.getByRole("button", { name: "Gravar" }));

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual([
      2026,
      3,
      { marketingNetCents: { uber_eats: 12_050, glovo: 0, bolt_food: 0 }, offeredNetCents: { uber_eats: 0, glovo: 3_500, bolt_food: 0 } },
    ]);
  });
});

