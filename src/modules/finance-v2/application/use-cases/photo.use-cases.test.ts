import { describe, expect, it } from "vitest";
import { CheckPhotoUseCase } from "./photo.use-cases.ts";
import type { PhotoToolsPort } from "../../domain/ports/out/photo-tools.port.ts";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";

const AT = "A:599999993*B:999999990*C:PT*D:FS*E:N*F:20261213*G:FS 1/100*H:ABCD1234-100*I1:PT*N:8.33*O:52.45*Q:ab12*R:2794";
const photo: IncomingFile = { name: "IMG_0001.HEIC", type: "image/heic", size: 2_000_000, handle: {} };
const tools = (over: Partial<PhotoToolsPort>): PhotoToolsPort => ({
  prepare: async (f) => ({ ok: true, file: { ...f, name: "IMG_0001.jpg", type: "image/jpeg" } }),
  readQrs: async () => [AT],
  ...over,
});

describe("verificar a fotografia antes de enviar (2026-12-13)", () => {
  it("convertida para JPG e QR da AT lido → pronta a enviar, com o total", async () => {
    const r = await new CheckPhotoUseCase(tools({})).execute(photo);
    expect(r).toMatchObject({ ok: true, file: { name: "IMG_0001.jpg", type: "image/jpeg" }, check: { kind: "invoice_qr", qr: { totalCents: 5245 } } });
  });

  it("o browser não abre a imagem → mensagem exata, não envia", async () => {
    const r = await new CheckPhotoUseCase(tools({ prepare: async () => ({ ok: false, message: "HEIC não suportado" }) })).execute(photo);
    expect(r).toEqual({ ok: false, message: "HEIC não suportado" });
  });

  it("o leitor de QR rebenta → conta como «sem QR» (pode enviar na mesma)", async () => {
    const r = await new CheckPhotoUseCase(tools({ readQrs: async () => { throw new Error("wasm"); } })).execute(photo);
    expect(r).toMatchObject({ ok: true, check: { kind: "no_qr" } });
  });
});
