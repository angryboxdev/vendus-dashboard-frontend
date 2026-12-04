import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { FinanceV2Layout } from "../../../finance-v2/adapters/in/FinanceV2Layout.tsx";
import { AppearancePicker } from "./AppearancePicker.tsx";

/** Barra (seletor) + Financeiro (que aplica o tema), como na app. */
function renderApp(path = "/p") {
  const { container } = render(
    <MemoryRouter initialEntries={[path]}>
      <AppearancePicker />
      <Routes>
        <Route path="/p" element={<FinanceV2Layout />}>
          <Route index element={<p>conteúdo</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const theme = () => container.querySelector("[data-fv2-theme]")!.getAttribute("data-fv2-theme");
  return { theme };
}

describe("Aparência na barra lateral", () => {
  beforeEach(() => localStorage.clear());

  it("abre no tema principal (claro) e mostra só ícones, sem os nomes internos", () => {
    const { theme } = renderApp();
    expect(theme()).toBe("moderna");
    const group = screen.getByRole("radiogroup", { name: "Aparência" });
    expect(group).not.toHaveTextContent(/moderna|ousada|criativa/i);
    expect(screen.getByRole("radio", { name: "Claro (padrão)" })).toHaveAttribute("aria-checked", "true");
  });

  it("clicar num ícone muda o Financeiro e a escolha fica guardada", async () => {
    const { theme } = renderApp();
    await userEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(theme()).toBe("ousada");
    expect(screen.getByRole("radio", { name: "Escuro" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("app.appearance")).toBe("ousada");
  });

  it("um link com ?tema= abre nesse tema e fica escolhido", () => {
    const { theme } = renderApp("/p?tema=criativa");
    expect(theme()).toBe("criativa");
    expect(screen.getByRole("radio", { name: "Cores da marca" })).toHaveAttribute("aria-checked", "true");
  });
});
