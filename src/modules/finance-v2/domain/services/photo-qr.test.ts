import { describe, expect, it } from "vitest";
import { checkPhotoQrs, parsePhotoQr } from "./photo-qr.ts";

// QR da AT fictício (talão de supermercado).
const AT = "A:599999993*B:999999990*C:PT*D:FS*E:N*F:20261213*G:FS 70030142026001/072618*H:ABCD1234-072618*I1:PT*I3:10.28*I4:0.62*I7:33.54*I8:7.71*L:0.30*N:8.33*O:52.45*Q:ab12*R:2794";

describe("QR da AT lido no telemóvel antes de enviar", () => {
  it("lê emitente, tipo, número, data e total", () => {
    expect(parsePhotoQr(AT)).toEqual({ issuerNif: "599999993", buyerNif: "999999990", documentType: "FS", documentNumber: "FS 70030142026001/072618", issueDate: "2026-12-13", totalCents: 5245 });
  });

  it("não é QR da AT (URL, campos em falta, NIF ou total inválidos) → null", () => {
    expect(parsePhotoQr("https://promo.example.invalid/x")).toBeNull();
    expect(parsePhotoQr(AT.replace("A:599999993", "A:12"))).toBeNull();
    expect(parsePhotoQr(AT.replace("O:52.45", "O:1e309"))).toBeNull();
    expect(parsePhotoQr(AT.replace("*G:FS 70030142026001/072618", ""))).toBeNull();
    expect(parsePhotoQr("")).toBeNull();
  });

  it("promoção + AT → decide o da AT; pró-forma → não é fatura; nada → sem QR", () => {
    expect(checkPhotoQrs(["https://promo.example.invalid/x", AT])).toMatchObject({ kind: "invoice_qr", qr: { totalCents: 5245 } });
    expect(checkPhotoQrs([AT.replace("D:FS", "D:PF")]).kind).toBe("not_invoice");
    expect(checkPhotoQrs([]).kind).toBe("no_qr");
  });
});
