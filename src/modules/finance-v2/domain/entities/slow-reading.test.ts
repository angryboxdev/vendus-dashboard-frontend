import { describe, expect, it } from "vitest";
import { isSlowReading } from "./received-document.ts";

describe("leitura a demorar mais do que o habitual", () => {
  const now = new Date("2026-12-05T00:30:00Z");
  it("só a ler, com hora de início, e há mais de 30 s", () => {
    expect(isSlowReading({ status: "reading", readingSince: "2026-12-05T00:29:20Z" }, now)).toBe(true);
    expect(isSlowReading({ status: "reading", readingSince: "2026-12-05T00:29:45Z" }, now)).toBe(false);
    expect(isSlowReading({ status: "reading", readingSince: null }, now)).toBe(false);
    expect(isSlowReading({ status: "received", readingSince: "2026-12-05T00:20:00Z" }, now)).toBe(false);
  });
});
