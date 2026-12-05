import { describe, expect, it } from "vitest";
import { canReadWithAi } from "./received-document.ts";

describe("«É fatura — ler com IA»", () => {
  it("só nos documentos recusados por não terem QR da AT", () => {
    expect(canReadWithAi({ status: "not_invoice", errorCode: "no_qr" })).toBe(true);
    expect(canReadWithAi({ status: "not_invoice", errorCode: "not_invoice" })).toBe(false);
    expect(canReadWithAi({ status: "read_error", errorCode: "no_qr" })).toBe(false);
  });
});
