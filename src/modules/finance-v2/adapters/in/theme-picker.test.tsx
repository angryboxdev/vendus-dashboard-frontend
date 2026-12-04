import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { FinanceV2Layout } from "./FinanceV2Layout.tsx";

function renderFrame(path = "/p") {
  const { container } = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/p" element={<FinanceV2Layout />}>
          <Route index element={<p>conteúdo</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const frame = () => container.querySelector("[data-fv2-theme]")!.getAttribute("data-fv2-theme");
  return { frame };
}

describe("Seletor de aparência", () => {
  beforeEach(() => localStorage.clear());

  it("abre no tema principal (claro) e mostra só ícones, sem os nomes internos", () => {
    const { frame } = renderFrame();
    expect(frame()).toBe("moderna");
    const group = screen.getByRole("radiogroup", { name: "Aparência" });
    expect(group).not.toHaveTextContent(/moderna|ousada|criativa/i);
    expect(screen.getByRole("radio", { name: "Claro (padrão)" })).toHaveAttribute("aria-checked", "true");
  });

  it("clicar num ícone muda o tema e a escolha fica guardada", async () => {
    const { frame } = renderFrame();
    await userEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(frame()).toBe("ousada");
    expect(localStorage.getItem("finance-v2.theme")).toBe("ousada");
  });

  it("um link com ?tema= abre nesse tema", () => {
    const { frame } = renderFrame("/p?tema=criativa");
    expect(frame()).toBe("criativa");
  });
});
