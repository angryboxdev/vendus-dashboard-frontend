import { describe, expect, it } from "vitest";
import { sortByArrival } from "./review.ts";

const inv = (id: string, entryNumber: number | null, at: string) => ({ id, entryNumber, origin: { channel: "upload" as const, at, by: null, emailFrom: null } });

describe("Fila «Por rever» por ordem de chegada", () => {
  it("pelo Nº de lançamento (a mais antiga primeiro); sem número, pela hora de entrada", () => {
    const rows = [inv("c", 206, "2026-12-05T17:13:08Z"), inv("a", 204, "2026-12-05T17:13:06Z"), inv("x", null, "2026-12-05T17:20:00Z"), inv("b", 205, "2026-12-05T17:13:07Z"), inv("old", 158, "2026-10-29T10:55:26Z")];
    expect(sortByArrival(rows).map((r) => r.id)).toEqual(["old", "a", "b", "c", "x"]);
  });
});

import { hasLinesToCategorize, mergeSuggestedCategories } from "./review.ts";

describe("Categorias sugeridas ao abrir a revisão (2026-12-06)", () => {
  const l = (id: string, categoryId: string | null, extra: Record<string, unknown> = {}) => ({ id, description: id, quantity: 1, unitCents: 100, vatRate: 6, totalCents: 106, categoryId, ...extra });

  it("só pede quando há linhas lidas sem categoria numa fatura por rever", () => {
    expect(hasLinesToCategorize({ reviewStatus: "to_review", lines: [l("a", null)] })).toBe(true);
    expect(hasLinesToCategorize({ reviewStatus: "to_review", lines: [l("a", "cat")] })).toBe(false);
    expect(hasLinesToCategorize({ reviewStatus: "to_review", lines: [l("x", null, { addedToReconcile: true })] })).toBe(false);
    expect(hasLinesToCategorize({ reviewStatus: "confirmed", lines: [l("a", null)] })).toBe(false);
  });

  it("junta só nas linhas ainda vazias — o que o utilizador escolheu fica", () => {
    const inv = { lines: [l("a", null), l("b", "escolhida"), l("c", null)] };
    const merged = mergeSuggestedCategories(inv, [{ lineId: "a", categoryId: "ingredientes" }, { lineId: "b", categoryId: "outra" }]);
    expect(merged.lines.map((x) => x.categoryId)).toEqual(["ingredientes", "escolhida", null]);
    expect(mergeSuggestedCategories(inv, [])).toBe(inv);
  });
});
