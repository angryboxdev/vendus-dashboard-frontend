import { describe, expect, it } from "vitest";
import { combineIdentityFiles } from "./identity-files.combiner.ts";

// A junção de fotos num PDF usa canvas/createImageBitmap (só no browser); aqui ficam os casos sem desenho.
describe("combineIdentityFiles", () => {
  it("um ficheiro só vai tal como está", async () => {
    const f = new File(["x"], "frente.jpeg", { type: "image/jpeg" });
    expect(await combineIdentityFiles([f], "titulo_residencia")).toBe(f);
  });

  it("com um PDF no grupo, fica o PDF (não se juntam PDFs no browser)", async () => {
    const img = new File(["x"], "verso.jpeg", { type: "image/jpeg" });
    const pdf = new File(["%PDF"], "frente.pdf", { type: "application/pdf" });
    expect(await combineIdentityFiles([img, pdf], "titulo_residencia")).toBe(pdf);
  });
});
