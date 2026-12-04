import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { SettingsBranchPage } from "./SettingsBranchPage.tsx";
import { SettingsCategoriesPage } from "./SettingsCategoriesPage.tsx";
import { SettingsLayout } from "./SettingsLayout.tsx";
import { SETTINGS_BRANCH_PATH, SETTINGS_CATEGORIES_PATH } from "./routes.ts";

// Dados fictícios (servidor em memória).
function renderAt(path: string) {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<SettingsLayout />}>
            <Route path={SETTINGS_CATEGORIES_PATH} element={<SettingsCategoriesPage />} />
            <Route path={SETTINGS_BRANCH_PATH} element={<SettingsBranchPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </FinanceV2Provider>,
  );
  return store;
}

describe("Configurações › Categorias", () => {
  it("mostra as quatro secções e as categorias com a linha da DRE e as regras", async () => {
    renderAt(SETTINGS_CATEGORIES_PATH);
    const nav = screen.getByRole("navigation", { name: "Secções das configurações" });
    for (const s of ["Categorias", "Faturas", "Contabilidade", "Ramo e módulos"]) expect(within(nav).getByText(s)).toBeInTheDocument();
    const outros = await screen.findByRole("region", { name: "Outros gastos" });
    expect(within(outros).getByText("DRE · Outros gastos")).toBeInTheDocument();
    expect(within(outros).getByText("IVA dedutível a 50%")).toBeInTheDocument();
  });

  it("subcategoria em uso diz «Desativar» e, ao carregar, explica porque não se apaga", async () => {
    const store = renderAt(SETTINGS_CATEGORIES_PATH);
    const cmv = await screen.findByRole("region", { name: "Custo das vendas" });
    const row = within(cmv).getByText("Mercadorias").closest("[role=\"row\"]") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "Desativar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("«Mercadorias» foi desativada");
    expect(store.catalog.subcategories.find((s) => s.id === "cat-mercadorias")?.active).toBe(false);
  });

  it("nova subcategoria com nome repetido mostra a razão e não fecha", async () => {
    renderAt(SETTINGS_CATEGORIES_PATH);
    const cmv = await screen.findByRole("region", { name: "Custo das vendas" });
    await userEvent.click(within(cmv).getByRole("button", { name: /Subcategoria/ }));
    await userEvent.type(screen.getByLabelText("Nome"), "Bebidas");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma subcategoria com este nome");
  });
});

describe("Configurações › Ramo e módulos", () => {
  it("mudar para «Outro ramo» pede confirmação e desliga os pacotes", async () => {
    const store = renderAt(SETTINGS_BRANCH_PATH);
    await userEvent.click(await screen.findByRole("radio", { name: /Outro ramo/ }));
    expect(store.settings.branch).toBe("restauracao");
    await userEvent.click(screen.getByRole("button", { name: "Mudar de ramo" }));
    expect(store.settings.branch).toBe("outro");
    expect(store.settings.packages.stock).toBe(false);
  });
});
