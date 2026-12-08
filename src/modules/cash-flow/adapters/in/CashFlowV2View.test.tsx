import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CashFlowProvider, type CashFlowModule } from "../../cash-flow.module.tsx";
import type { CashFlowToClassify } from "../../domain/entities/cash-flow.ts";
import { sampleFlows, sampleReport, sampleToClassify } from "../../domain/services/fixtures.ts";
import { sampleDre, sampleRestaurantSales } from "../../domain/services/dre-fixtures.ts";
import { sampleParameters, sampleReconciliation } from "../../domain/services/sales-reconciliation-fixtures.ts";
import { CashFlowV2View } from "./CashFlowV2View.tsx";

// O jsdom não tem ResizeObserver (recharts e o seletor em vidro).
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(() => localStorage.clear());

function fakeModule(opts: { toClassify?: CashFlowToClassify | null; withFlows?: boolean; confirmed?: string[][] } = {}): CashFlowModule {
  const { toClassify = sampleToClassify(), withFlows = true, confirmed = [] } = opts;
  return {
    getCashFlow: { execute: async () => ({ ...sampleReport(), ...(withFlows && { flows: sampleFlows() }) }) },
    getToHandle: { execute: async () => null },
    getToClassify: { execute: async () => toClassify },
    confirmPassThrough: {
      execute: async (_y, _m, creditId, debitId) => {
        confirmed.push([creditId, debitId]);
      },
    },
    getDre: { execute: async () => sampleDre() },
    getDreRestaurantSales: { execute: async () => sampleRestaurantSales() },
    getDreEntries: { execute: async () => null },
    getSalesReconciliation: { execute: async () => sampleReconciliation() },
    getDreParameters: { execute: async () => sampleParameters() },
    saveDreParameters: { execute: async () => sampleParameters() },
    saveDeliveryExtras: { execute: async () => sampleParameters() },
  };
}

function renderView(mod: CashFlowModule) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CashFlowProvider module={mod}>
          <CashFlowV2View year={2026} month={3} />
        </CashFlowProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const kpi = (label: string) => within(screen.getByRole("region", { name: label }));

describe("CashFlowV2View — operacional | real", () => {
  it("abre em Operacional: só a operação, com o real ao lado", async () => {
    renderView(fakeModule());
    expect(await screen.findByRole("region", { name: "Gerado pela operação" })).toBeInTheDocument();
    expect(kpi("Entradas").getByText(/1500,00/)).toBeInTheDocument();
    expect(kpi("Gerado pela operação").getByText(/\+1100,00/)).toBeInTheDocument();
    expect(kpi("Resultado real").getByText(/\+1300,00/)).toBeInTheDocument();
    expect(screen.getByText(/Ficam de fora/)).toHaveTextContent("2 movimentos por classificar");
    const out = within(screen.getByRole("region", { name: "Para onde foi" }));
    expect(out.getByText("Pessoal")).toBeInTheDocument();
    expect(out.queryByText("Equipamentos")).not.toBeInTheDocument();
  });

  it("Real conta tudo e a escolha fica lembrada", async () => {
    renderView(fakeModule());
    await screen.findByRole("region", { name: "Gerado pela operação" });
    await userEvent.click(screen.getByRole("radio", { name: "Real" }));
    expect(kpi("Entradas").getByText(/2200,00/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Para onde foi" })).getByText("Equipamentos")).toBeInTheDocument();
    expect(localStorage.getItem("cash-flow:mode")).toBe("real");
  });

  it("sugere a passagem e confirma o par", async () => {
    const confirmed: string[][] = [];
    renderView(fakeModule({ confirmed }));
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar passagem" }));
    expect(confirmed).toEqual([["in-1", "out-1"]]);
    expect(screen.getByText(/parece uma/)).toHaveTextContent("Entrou 200,00");
  });

  it("sem permissão de Bancos: só os totais, sem descritivos", async () => {
    renderView(fakeModule({ toClassify: null }));
    expect(await screen.findByText(/Quem tem acesso aos Bancos/)).toHaveTextContent("2 movimentos por classificar. Há 1 passagem provável.");
    expect(screen.queryByText(/EMPRESA EXEMPLO/)).not.toBeInTheDocument();
  });

  it("servidor sem `flows`: mostra a página anterior", async () => {
    renderView(fakeModule({ withFlows: false }));
    expect(await screen.findByText("Resultado")).toBeInTheDocument();
  });
});
