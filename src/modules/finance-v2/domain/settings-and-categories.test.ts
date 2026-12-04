import { describe, expect, it } from "vitest";
import type { CategoryCatalog } from "./entities/category-catalog.ts";
import type { FinanceSettings } from "./ports/out/finance-settings.port.ts";
import { groupProblems, invoiceCategories, removalOutcome, subcategoryProblems, vatLabel } from "./services/category-rules.ts";
import { applySettingsPatch } from "./services/settings-rules.ts";

const catalog: CategoryCatalog = {
  modelName: "Teste",
  dreLines: ["Custo das vendas", "Outros gastos"],
  groups: [
    { id: "g1", name: "Custo das vendas", dreLine: "Custo das vendas" },
    { id: "g2", name: "Outros", dreLine: "Outros gastos" },
  ],
  subcategories: [
    { id: "s1", groupId: "g1", name: "Mercadorias", vat: { kind: "full" }, stockByDefault: true, active: true },
    { id: "s2", groupId: "g2", name: "Combustíveis", vat: { kind: "partial", percent: 50 }, stockByDefault: false, active: true },
    { id: "s3", groupId: "g2", name: "Antiga", vat: { kind: "none" }, stockByDefault: false, active: false },
  ],
  usage: { s1: 4 },
};

describe("Categorias — regras", () => {
  it("categoria: nome obrigatório, único (sem maiúsculas/espaços) e linha da DRE da lista", () => {
    expect(groupProblems({ id: null, name: "  ", dreLine: "Outros gastos" }, catalog)).toEqual(["Falta o nome da categoria."]);
    expect(groupProblems({ id: null, name: " custo DAS vendas ", dreLine: "Outros gastos" }, catalog)).toEqual(["Já existe uma categoria com este nome."]);
    expect(groupProblems({ id: "g1", name: "Custo das vendas", dreLine: "Custo das vendas" }, catalog)).toEqual([]);
    expect(groupProblems({ id: null, name: "Nova", dreLine: "Inventada" }, catalog)).toEqual(["Escolha a linha da DRE."]);
  });

  it("subcategoria: única dentro da categoria; o mesmo nome noutra categoria é permitido", () => {
    const base = { id: null, vat: { kind: "full" } as const, stockByDefault: false, active: true };
    expect(subcategoryProblems({ ...base, groupId: "g1", name: "mercadorias" }, catalog)).toEqual(["Já existe uma subcategoria com este nome nesta categoria."]);
    expect(subcategoryProblems({ ...base, groupId: "g2", name: "Mercadorias" }, catalog)).toEqual([]);
    expect(subcategoryProblems({ ...base, groupId: "nao-existe", name: "X" }, catalog)).toEqual(["Escolha a categoria."]);
  });

  it("IVA parcial: inteiro entre 1 e 99", () => {
    const d = (percent: number) => ({ id: null, groupId: "g2", name: "X", vat: { kind: "partial", percent } as const, stockByDefault: false, active: true });
    expect(subcategoryProblems(d(0), catalog)).toHaveLength(1);
    expect(subcategoryProblems(d(100), catalog)).toHaveLength(1);
    expect(subcategoryProblems(d(12.5), catalog)).toHaveLength(1);
    expect(subcategoryProblems(d(50), catalog)).toEqual([]);
  });

  it("em uso → desativa; sem uso → apaga", () => {
    expect(removalOutcome("s1", catalog)).toBe("deactivate");
    expect(removalOutcome("s2", catalog)).toBe("delete");
  });

  it("a fatura só vê subcategorias ativas, com o nome da categoria", () => {
    expect(invoiceCategories(catalog)).toEqual([
      { id: "s1", name: "Mercadorias", group: "Custo das vendas", stockByDefault: true },
      { id: "s2", name: "Combustíveis", group: "Outros", stockByDefault: false },
    ]);
  });

  it("rótulo do IVA", () => {
    expect(vatLabel({ kind: "full" })).toBe("IVA dedutível");
    expect(vatLabel({ kind: "partial", percent: 50 })).toBe("IVA dedutível a 50%");
    expect(vatLabel({ kind: "none" })).toBe("IVA não dedutível");
  });
});

describe("Configurações — ramo e pacotes", () => {
  const current: FinanceSettings = {
    sendInvoicesToStock: true,
    autoConfirmWithQr: false,
    stockModuleActive: true,
    inboundEmailAddress: null,
    vatPeriodicity: "quarterly",
    branch: "restauracao",
    packages: { deliveryPlatforms: true, salesReconciliation: true, stock: true },
  };

  it("outro ramo desliga todos os pacotes, o Stock e o envio de faturas ao Stock", () => {
    const next = applySettingsPatch(current, { branch: "outro" });
    expect(next.packages).toEqual({ deliveryPlatforms: false, salesReconciliation: false, stock: false });
    expect(next.stockModuleActive).toBe(false);
    expect(next.sendInvoicesToStock).toBe(false);
  });

  it("desligar o pacote Stock desliga o envio ao Stock; os outros pacotes mantêm-se", () => {
    const next = applySettingsPatch(current, { packages: { ...current.packages, stock: false } });
    expect(next.stockModuleActive).toBe(false);
    expect(next.sendInvoicesToStock).toBe(false);
    expect(next.packages.deliveryPlatforms).toBe(true);
  });

  it("noutro ramo não se ligam pacotes", () => {
    const other = applySettingsPatch(current, { branch: "outro" });
    expect(applySettingsPatch(other, { packages: { ...other.packages, stock: true } }).packages.stock).toBe(false);
  });

  it("periodicidade do IVA muda sem mexer no resto", () => {
    expect(applySettingsPatch(current, { vatPeriodicity: "monthly" })).toEqual({ ...current, vatPeriodicity: "monthly" });
  });
});
