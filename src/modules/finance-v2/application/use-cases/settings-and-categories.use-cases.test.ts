import { describe, expect, it } from "vitest";
import { InMemoryCategoryCatalogAdapter, InMemoryFinanceSettingsAdapter, InMemoryFinanceStore, InMemoryInvoiceApiAdapter } from "../../adapters/out/in-memory-finance.adapters.ts";
import { CatalogValidationError } from "../../domain/entities/category-catalog.ts";
import { GetCategoryCatalogUseCase, RemoveSubcategoryUseCase, SaveCategoryGroupUseCase, SaveSubcategoryUseCase } from "./category-catalog.use-cases.ts";
import { UpdateFinanceSettingsUseCase } from "./settings.use-cases.ts";

// Dados fictícios (servidor em memória do protótipo).
function setup() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  const catalog = new InMemoryCategoryCatalogAdapter(store);
  return {
    store,
    get: new GetCategoryCatalogUseCase(catalog),
    saveGroup: new SaveCategoryGroupUseCase(catalog),
    saveSub: new SaveSubcategoryUseCase(catalog),
    remove: new RemoveSubcategoryUseCase(catalog),
    invoiceApi: new InMemoryInvoiceApiAdapter(store),
  };
}

describe("Categorias (use cases)", () => {
  it("nova subcategoria aparece nas faturas; nome repetido é recusado com a razão", async () => {
    const t = setup();
    const id = await t.saveSub.execute({ id: null, groupId: "grp-cmv", name: "Congelados", vat: { kind: "full" }, stockByDefault: true, active: true });
    expect((await t.invoiceApi.listCategories()).find((c) => c.id === id)).toMatchObject({ name: "Congelados", group: "Custo das vendas", stockByDefault: true });
    await expect(t.saveSub.execute({ id: null, groupId: "grp-cmv", name: "congelados", vat: { kind: "full" }, stockByDefault: false, active: true })).rejects.toBeInstanceOf(CatalogValidationError);
  });

  it("remover: em uso → desativada (sai das faturas novas); sem uso → apagada", async () => {
    const t = setup();
    const usage = (await t.get.execute()).usage;
    expect(usage["cat-mercadorias"]).toBeGreaterThan(0);
    expect(await t.remove.execute("cat-mercadorias")).toBe("deactivated");
    expect((await t.get.execute()).subcategories.find((s) => s.id === "cat-mercadorias")?.active).toBe(false);
    expect((await t.invoiceApi.listCategories()).some((c) => c.id === "cat-mercadorias")).toBe(false);

    expect(usage["cat-refeicoes"] ?? 0).toBe(0);
    expect(await t.remove.execute("cat-refeicoes")).toBe("deleted");
    expect((await t.get.execute()).subcategories.some((s) => s.id === "cat-refeicoes")).toBe(false);
  });

  it("editar a categoria muda o nome que a fatura mostra", async () => {
    const t = setup();
    await t.saveGroup.execute({ id: "grp-cmv", name: "Matérias-primas", dreLine: "Custo das vendas" });
    expect((await t.invoiceApi.listCategories()).find((c) => c.id === "cat-bebidas")?.group).toBe("Matérias-primas");
  });
});

describe("Configurações (use case)", () => {
  it("grava já com as regras do ramo aplicadas", async () => {
    const store = new InMemoryFinanceStore({ schedule: () => {} });
    const s = await new UpdateFinanceSettingsUseCase(new InMemoryFinanceSettingsAdapter(store)).execute({ branch: "outro" });
    expect(s.stockModuleActive).toBe(false);
    expect(store.settings.packages.stock).toBe(false);
    expect(store.settings.sendInvoicesToStock).toBe(false);
  });
});
