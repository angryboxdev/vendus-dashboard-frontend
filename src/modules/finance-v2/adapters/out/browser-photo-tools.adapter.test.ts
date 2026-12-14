import { describe, expect, it } from "vitest";
import { scaleLadder } from "./browser-photo-tools.adapter.ts";

describe("escada de escalas do leitor de QR no browser (igual à do servidor)", () => {
  it("começa no máximo de 16 MP e desce 12% de cada vez até 600 px", () => {
    const widths = scaleLadder(3213, 5712);
    expect(widths[0]! * Math.round((widths[0]! * 5712) / 3213)).toBeLessThanOrEqual(16_006_000);
    expect(widths.at(-1)).toBeGreaterThanOrEqual(600);
    for (let i = 1; i < widths.length; i++) expect(widths[i]! / widths[i - 1]!).toBeCloseTo(0.88, 2);
  });

  it("imagem pequena: só a própria largura", () => {
    expect(scaleLadder(640, 480)).toEqual([640]);
  });
});
