import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataWarnings } from "./DataWarnings.tsx";

describe("DataWarnings (F6)", () => {
  it("mostra o erro e cada aviso com a mensagem exata; sem nada, não aparece", () => {
    const { container, rerender } = render(<DataWarnings warnings={[]} error={null} />);
    expect(container.textContent).toBe("");
    rerender(<DataWarnings warnings={["Não foi possível ler os pagamentos do banco (503)."]} error="Sem rede" />);
    expect(screen.getByText("Sem rede")).toBeTruthy();
    expect(screen.getByText("Não foi possível ler os pagamentos do banco (503).")).toBeTruthy();
  });
});
