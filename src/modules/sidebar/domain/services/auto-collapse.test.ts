import { describe, expect, it } from "vitest";
import { autoCollapsesSidebar } from "./auto-collapse.ts";

describe("barra lateral recolhe sozinha nos ecrãs de documento", () => {
  it("ficha e revisão de uma fatura", () => {
    expect(autoCollapsesSidebar("/prototipo/financeiro/faturas/abc-123")).toBe(true);
    expect(autoCollapsesSidebar("/prototipo/financeiro/faturas/rever/abc-123")).toBe(true);
  });
  it("mês da conciliação bancária (2026-12-11)", () => {
    expect(autoCollapsesSidebar("/financial/bank-statements/banks/b1/accounts/a1/2026/12")).toBe(true);
    expect(autoCollapsesSidebar("/financial/bank-statements/banks/b1/accounts/a1")).toBe(false);
  });
  it("lista de faturas e outros ecrãs não", () => {
    expect(autoCollapsesSidebar("/prototipo/financeiro/faturas")).toBe(false);
    expect(autoCollapsesSidebar("/prototipo/financeiro/faturas/")).toBe(false);
    expect(autoCollapsesSidebar("/financial/bank-statements")).toBe(false);
  });
});
