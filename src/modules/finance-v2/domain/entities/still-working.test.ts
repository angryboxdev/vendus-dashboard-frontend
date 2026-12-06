import { describe, expect, it } from "vitest";
import { isStillWorking } from "./received-document.ts";

describe("isStillWorking — ainda há trabalho no servidor? (2026-12-06)", () => {
  it("na fila, a ler, ou pronta com as linhas ainda por ler", () => {
    expect(isStillWorking({ status: "received" })).toBe(true);
    expect(isStillWorking({ status: "reading" })).toBe(true);
    expect(isStillWorking({ status: "ready", linesPending: true })).toBe(true);
  });
  it("pronta sem linhas por ler, ou acabada noutro estado → não", () => {
    expect(isStillWorking({ status: "ready" })).toBe(false);
    expect(isStillWorking({ status: "not_invoice" })).toBe(false);
    expect(isStillWorking({ status: "duplicate", linesPending: true })).toBe(false);
  });
});
