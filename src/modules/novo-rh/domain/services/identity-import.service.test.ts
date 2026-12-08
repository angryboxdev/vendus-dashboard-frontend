import { describe, expect, it } from "vitest";
import type { IdentityImportResult, ReadIdentityDocument } from "../entities/identity-import.ts";
import { applyImport, attachmentsFrom, ddmmyyyy, toFormValue } from "./identity-import.service.ts";
import { countryName } from "./person-fields.service.ts";

const doc = (o: Partial<ReadIdentityDocument>): ReadIdentityDocument => ({
  fileIndex: 0,
  fileName: "doc.pdf",
  kind: "passaporte",
  fields: { firstName: null, lastName: null, documentNumber: null, birthDate: null, sex: null, nationality: null, expiryDate: null, nif: null, niss: null },
  mrzVerified: false,
  warnings: [],
  ...o,
});
const result = (o: Partial<IdentityImportResult>): IdentityImportResult => ({ documents: [], suggested: {}, sources: {}, conflicts: [], ...o });

describe("importar documento — aplicar ao formulário", () => {
  it("género e nacionalidade passam para os valores das listas da ficha", () => {
    expect(toFormValue("gender", "F")).toBe("Feminino");
    expect(toFormValue("gender", "M")).toBe("Masculino");
    expect(toFormValue("nationality", "NP")).toBe(countryName("NP"));
    expect(toFormValue("nif", "123456789")).toBe("123456789");
  });

  it("preenche os campos encontrados, substitui o que lá estava e mantém o resto", () => {
    const r = applyImport(
      { firstName: "X", email: "ana@empresa.pt" },
      result({ suggested: { firstName: "Ana", lastName: "da Costa", gender: "F", birthDate: "1990-01-15", idCardNumber: "123456789ZZ1" } }),
    );
    expect(r.form).toEqual({ firstName: "Ana", lastName: "da Costa", gender: "Feminino", birthDate: "1990-01-15", idCardNumber: "123456789ZZ1", email: "ana@empresa.pt" });
    expect(r.filled).toEqual(["firstName", "lastName", "birthDate", "gender", "idCardNumber"]);
  });
});

describe("importar documento — ficheiros a guardar na ficha", () => {
  it("um por tipo, com a validade lida; desconhecidos ficam de fora", () => {
    const r = result({
      documents: [
        doc({ fileIndex: 0, kind: "passaporte", fields: { ...doc({}).fields, expiryDate: "2030-01-01" } }),
        doc({ fileIndex: 1, kind: "titulo_residencia", fields: { ...doc({}).fields, expiryDate: "2027-05-01" } }),
        doc({ fileIndex: 1, kind: "titulo_residencia" }),
        doc({ fileIndex: 2, kind: null }),
      ],
    });
    expect(attachmentsFrom(r)).toEqual([
      { fileIndexes: [0], kind: "passaporte", expiresAt: "2030-01-01", save: true },
      { fileIndexes: [1], kind: "titulo_residencia", expiresAt: "2027-05-01", save: true },
    ]);
  });

  it("frente e verso em fotos separadas ficam um só documento, com a validade de qualquer dos lados", () => {
    const r = result({
      documents: [
        doc({ fileIndex: 0, kind: "titulo_residencia", fields: { ...doc({}).fields, expiryDate: "2029-03-15" } }),
        doc({ fileIndex: 1, kind: "titulo_residencia" }),
      ],
    });
    expect(attachmentsFrom(r)).toEqual([{ fileIndexes: [0, 1], kind: "titulo_residencia", expiresAt: "2029-03-15", save: true }]);
  });

  it("formata datas para o ecrã", () => {
    expect(ddmmyyyy("2031-01-02")).toBe("02/01/2031");
    expect(ddmmyyyy(null)).toBe("—");
  });
});
