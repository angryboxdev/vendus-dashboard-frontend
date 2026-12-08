import { describe, expect, it } from "vitest";
import { GetCashFlowUseCase } from "./get-cash-flow.use-case.ts";
import { GetCashFlowToHandleUseCase } from "./get-cash-flow-to-handle.use-case.ts";
import type { CashFlowApiPort } from "../../domain/ports/out/cash-flow-api.port.ts";
import { sampleReport } from "../../domain/services/fixtures.ts";
import { sampleDre, sampleRestaurantSales, sampleDreEntries } from "../../domain/services/dre-fixtures.ts";
import { sampleParameters, sampleReconciliation } from "../../domain/services/sales-reconciliation-fixtures.ts";
import { GetDreUseCase } from "./get-dre.use-case.ts";
import { ConfirmPassThroughUseCase, GetCashFlowToClassifyUseCase } from "./cash-flow-to-classify.use-case.ts";

function fakeApi(calls: [number, number][] = [], passThroughs: string[][] = []): CashFlowApiPort {
  return {
    getCashFlow: async (year, month) => {
      calls.push([year, month]);
      return sampleReport();
    },
    getToHandle: async () => ({ payables: { dueCents: 100, overdueCents: 40 }, invoicesToReview: 2 }),
    getToClassify: async () => ({ unclassified: [], passThroughCandidates: [] }),
    confirmPassThrough: async (year, month, creditId, debitId) => {
      passThroughs.push([String(year), String(month), creditId, debitId]);
    },
    getDre: async () => sampleDre(),
    getDreRestaurantSales: async () => sampleRestaurantSales(),
    getDreEntries: async () => sampleDreEntries(),
    getSalesReconciliation: async () => sampleReconciliation(),
    getDreParameters: async () => sampleParameters(),
    saveDreParameters: async () => sampleParameters(),
    saveDeliveryExtras: async () => sampleParameters(),
  };
}

describe("GetCashFlowUseCase", () => {
  it("pede o relatório do mês à API", async () => {
    const calls: [number, number][] = [];
    const report = await new GetCashFlowUseCase(fakeApi(calls)).execute(2026, 3);
    expect(calls).toEqual([[2026, 3]]);
    expect(report.totals.netCents).toBe(110_000);
  });
});

describe("GetCashFlowToHandleUseCase", () => {
  it("devolve o «Para tratar» da API", async () => {
    await expect(new GetCashFlowToHandleUseCase(fakeApi()).execute()).resolves.toEqual({
      payables: { dueCents: 100, overdueCents: 40 },
      invoicesToReview: 2,
    });
  });
});

describe("GetDreUseCase", () => {
  it("pede a DRE do mês à API", async () => {
    await expect(new GetDreUseCase(fakeApi()).execute(2026, 3)).resolves.toMatchObject({ restaurantSalesLoaded: false });
  });
});

describe("Fluxo V2 — por classificar e passagens", () => {
  it("pede o «por classificar» do mês e confirma uma passagem com o par certo", async () => {
    const sent: string[][] = [];
    const api = fakeApi([], sent);
    await expect(new GetCashFlowToClassifyUseCase(api).execute(2026, 11)).resolves.toEqual({ unclassified: [], passThroughCandidates: [] });
    await new ConfirmPassThroughUseCase(api).execute(2026, 11, "in-1", "out-1");
    expect(sent).toEqual([["2026", "11", "in-1", "out-1"]]);
  });
});
