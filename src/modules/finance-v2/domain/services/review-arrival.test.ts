import { describe, expect, it } from "vitest";
import { sortByArrival } from "./review.ts";

const inv = (id: string, entryNumber: number | null, at: string) => ({ id, entryNumber, origin: { channel: "upload" as const, at, by: null, emailFrom: null } });

describe("Fila «Por rever» por ordem de chegada", () => {
  it("pelo Nº de lançamento (a mais antiga primeiro); sem número, pela hora de entrada", () => {
    const rows = [inv("c", 206, "2026-12-05T17:13:08Z"), inv("a", 204, "2026-12-05T17:13:06Z"), inv("x", null, "2026-12-05T17:20:00Z"), inv("b", 205, "2026-12-05T17:13:07Z"), inv("old", 158, "2026-10-29T10:55:26Z")];
    expect(sortByArrival(rows).map((r) => r.id)).toEqual(["old", "a", "b", "c", "x"]);
  });
});
