import { describe, expect, it } from "vitest";
import { shortName, weekdayShort } from "./format.ts";

describe("Formatos da lista de faturas (2026-12-06)", () => {
  it("nome curto: 3 primeiras palavras e «…», sem pontuação solta antes", () => {
    expect(shortName("MAKRO CASH & CARRY PORTUGAL, S.A.")).toBe("MAKRO CASH &…");
    expect(shortName("UNIVERSALSAFE - SERVIÇOS AMBIENTAIS, UNIPESSOAL LDA")).toBe("UNIVERSALSAFE - SERVIÇOS…");
    expect(shortName("Águas e Energia do Porto, EM")).toBe("Águas e Energia…");
    expect(shortName("LYKOS FINANCE, LDA")).toBe("LYKOS FINANCE, LDA");
  });

  it("dia da semana curto, com o mês quando a lista cobre vários meses", () => {
    expect(weekdayShort("2026-10-22")).toBe("qui");
    expect(weekdayShort("2026-10-25", true)).toBe("dom · out");
  });
});
