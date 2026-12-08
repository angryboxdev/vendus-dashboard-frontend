import { describe, expect, it } from "vitest";
import { deliveryExtrasStatus, deliveryParametersUse, dreConfidencePct, fromDeliveryExtrasForm, platformLabel, toDeliveryExtrasForm } from "./dre-view.ts";
import { sampleDre } from "./dre-fixtures.ts";

describe("dreConfidencePct", () => {
  it("parte dos gastos com categoria e IVA conhecido, sem contar duas vezes o que está por classificar", () => {
    expect(dreConfidencePct(sampleDre())).toBe(90);
    const r = sampleDre();
    r.expenses = { ...r.expenses, totalNetCents: 0 };
    expect(dreConfidencePct(r)).toBeNull();
  });

  it("nomes das plataformas", () => {
    expect(platformLabel("uber_eats")).toBe("Uber Eats");
    expect(platformLabel("outra")).toBe("outra");
  });
});

describe("deliveryParametersUse", () => {
  it("sem extratos: os parâmetros valem para todas; com extratos: diz quais vêm deles e a quais as taxas ainda se aplicam", () => {
    expect(deliveryParametersUse(sampleDre())).toEqual({ fromStatements: [], ratesNote: null });
    expect(deliveryParametersUse(null)).toEqual({ fromStatements: [], ratesNote: null });
    const dre = sampleDre();
    const uber = dre.revenue.byPlatform[0]!;
    dre.revenue.byPlatform = [{ ...uber, source: "statements", marketingNetCents: 41_659 }, { ...uber, platform: "bolt_food", source: "bank" }];
    expect(deliveryParametersUse(dre)).toEqual({
      fromStatements: [{ platform: "uber_eats", marketingNetCents: 41_659 }],
      ratesNote: "Usadas só em Bolt Food (sem extratos). Uber Eats: pelos extratos importados.",
    });
    dre.revenue.byPlatform = [{ ...uber, source: "statements" }];
    expect(deliveryParametersUse(dre).ratesNote).toMatch(/Todas as plataformas deste mês têm extratos importados \(Uber Eats\)/);
    // Pelo SAF-T (sem extrato) a comissão ainda sai da taxa dos parâmetros.
    dre.revenue.byPlatform = [{ ...uber, source: "statements" }, { ...uber, platform: "glovo", source: "saft" }];
    expect(deliveryParametersUse(dre).ratesNote).toBe("Usadas só em Glovo (sem extratos). Uber Eats: pelos extratos importados.");
  });
});

describe("deliveryExtrasStatus", () => {
  it("mês fechado com delivery sem extrato e nada lançado → por lançar; cobertura da Análise de Vendas", () => {
    const dre = sampleDre();
    dre.revenue.salesAnalysis = { closedDays: 31, storedDays: 29 };
    expect(deliveryExtrasStatus(dre)).toEqual({
      coverage: { closedDays: 31, storedDays: 29, missingDays: 2 },
      manualPlatforms: ["uber_eats", "glovo", "bolt_food"],
      confirmed: false,
      pending: true,
    });
    expect(deliveryExtrasStatus(null)).toBeNull();
  });

  it("já lançado, mês corrente ou só plataformas com extrato → não está por lançar", () => {
    const confirmed = sampleDre();
    confirmed.parameters = { ...confirmed.parameters, deliveryExtrasConfirmed: true };
    expect(deliveryExtrasStatus(confirmed)).toMatchObject({ pending: false, confirmed: true, coverage: null });
    const current = sampleDre();
    current.period = { ...current.period, isCurrentMonth: true };
    expect(deliveryExtrasStatus(current)!.pending).toBe(false);
    const statements = sampleDre();
    statements.revenue.byPlatform = [{ ...statements.revenue.byPlatform[0]!, source: "statements" }];
    expect(deliveryExtrasStatus(statements)).toMatchObject({ pending: false, manualPlatforms: ["glovo", "bolt_food"] });
  });
});

describe("formulário ads e oferecidas", () => {
  const parse = (s: string) => (/^\d+(,\d{1,2})?$/.test(s) ? Math.round(Number(s.replace(",", ".")) * 100) : null);

  it("euros por plataforma ↔ cêntimos; vazio = 0", () => {
    const form = toDeliveryExtrasForm({ marketingNetCents: { uber_eats: 12_050, glovo: 0, bolt_food: 0 }, offeredNetCents: { uber_eats: 0, glovo: 900, bolt_food: 0 } });
    expect(form.marketing.uber_eats).toBe("120,5");
    expect(form.offered.glovo).toBe("9");
    expect(fromDeliveryExtrasForm({ ...form, offered: { ...form.offered, bolt_food: "" } }, parse)).toEqual({
      ok: true,
      value: { marketingNetCents: { uber_eats: 12_050, glovo: 0, bolt_food: 0 }, offeredNetCents: { uber_eats: 0, glovo: 900, bolt_food: 0 } },
    });
  });

  it("sem oferecida guardada (mês antigo) começa a zero; valores inválidos dizem o campo", () => {
    const form = toDeliveryExtrasForm({ marketingNetCents: { uber_eats: 0, glovo: 0, bolt_food: 0 } });
    expect(form.offered).toEqual({ uber_eats: "0", glovo: "0", bolt_food: "0" });
    expect(fromDeliveryExtrasForm({ ...form, marketing: { ...form.marketing, glovo: "abc" } }, parse)).toEqual({ ok: false, invalid: ["marketing.glovo"] });
  });
});
