import { describe, expect, it } from "vitest";
import { balancesView, daysBetween, flowsView } from "./cash-flow-flows.ts";
import { sampleFlows } from "./fixtures.ts";

const labelOf = (kind: string | null) => `tipo:${kind}`;

describe("flowsView — operacional | real", () => {
  it("Operacional: só a operação; explica o que fica de fora", () => {
    const v = flowsView(sampleFlows(), "operational", labelOf);
    expect([v.inflowCents, v.outflowCents, v.netCents, v.marginPct]).toEqual([150_000, 40_000, 110_000, 73]);
    expect(v.ins.map((r) => r.label)).toEqual(["Terminal de pagamento (TPA)", "Uber Eats"]);
    expect(v.outs.map((r) => r.label)).toEqual(["Pessoal", "tipo:card_purchase"]);
    expect(v.leftOut).toEqual({ inflowCents: 70_000, outflowCents: 50_000, unclassifiedCount: 2 });
    expect(v.days.map((d) => d.accumulatedCents)).toEqual([90_000, 110_000, 110_000]);
  });

  it("Real: todas as atividades; a ponte vai da operação ao resultado real", () => {
    const v = flowsView(sampleFlows(), "real", labelOf);
    expect([v.inflowCents, v.outflowCents, v.netCents]).toEqual([220_000, 90_000, 130_000]);
    expect(v.bridge).toEqual([
      { activity: "operating", netCents: 110_000 },
      { activity: "investing", netCents: -30_000 },
      { activity: "financing", netCents: 50_000 },
      { activity: "unclassified", netCents: 0 },
    ]);
    expect(v.realNetCents).toBe(130_000);
    expect(v.operatingNetCents).toBe(110_000);
    expect(v.days.map((d) => [d.day, d.inflowCents, d.outflowCents])).toEqual([[1, 100_000, 10_000], [2, 120_000, 50_000], [3, 0, 30_000]]);
  });

  it("sem entradas a margem é null; linhas a zero não aparecem", () => {
    const f = sampleFlows();
    f.lines = f.lines.map((l) => (l.direction === "in" ? { ...l, amountCents: 0 } : l));
    const v = flowsView(f, "operational", labelOf);
    expect(v.marginPct).toBeNull();
    expect(v.ins).toEqual([]);
  });
});

describe("balancesView", () => {
  it("soma só as contas com saldo e conta as que não o têm", () => {
    const v = balancesView(sampleFlows().balances);
    expect([v.closingCents, v.changeCents, v.missing]).toEqual([600_000, 100_000, 1]);
    expect(v.accounts.map((a) => a.name)).toEqual(["Banco A · Ordem", "Banco B"]);
  });

  it("sem contas: tudo null", () => {
    expect(balancesView([])).toEqual({ closingCents: null, changeCents: null, accounts: [], missing: 0 });
  });
});

describe("daysBetween", () => {
  it("dias entre datas, sem sinal", () => {
    expect(daysBetween("2026-11-19", "2026-11-17")).toBe(2);
  });
});
