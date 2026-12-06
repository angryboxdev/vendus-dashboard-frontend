import { describe, expect, it } from "vitest";
import type { FinanceInvoice } from "./entities/invoice.ts";
import { linkDuplicates } from "./services/duplicates.ts";
import { canAutoConfirm, reviewIssues } from "./services/review.ts";

// Dados fictícios.
const invoice = (over: Partial<FinanceInvoice> = {}): FinanceInvoice => ({
  id: "inv-1", entryNumber: 1, documentType: "invoice", reviewStatus: "to_review",
  supplier: { id: "sup-1", name: "Distribuidora Exemplo", nif: "500000000" },
  number: "FT A/1", issueDate: "2026-11-20", dueDate: "2026-12-20", totalCents: 12_300, vatCents: 2_300,
  categoryId: "cat-1", categoryFromHistory: true, lines: [], readSource: "qr_at", lowConfidenceFields: [],
  documentName: "fatura.pdf", documentUrl: null, sendToStock: null, possibleDuplicateOf: null, bankMatchedCents: 0, manualPayment: null,
  origin: { channel: "upload", at: "2026-11-20T10:00:00Z", by: null, emailFrom: null }, bankMovements: [], history: [], qrVat: null,
  ...over,
});

describe("Duplicadas ligadas entre si (2026-12-06)", () => {
  it("mesmo fornecedor e mesmo número → cada uma aponta para a outra", () => {
    const a = invoice({ id: "a", entryNumber: 204 });
    const b = invoice({ id: "b", entryNumber: 207, number: " ft a/1 ", origin: { channel: "email", at: "2026-11-21T10:00:00Z", by: null, emailFrom: null } });
    const [la, lb] = linkDuplicates([a, b]);
    expect(la!.duplicateOf).toBe("b");
    expect(lb!.duplicateOf).toBe("a");
  });

  it("sem id de fornecedor, o NIF serve de âncora; fornecedores diferentes não", () => {
    const a = invoice({ id: "a", supplier: { id: null, name: "X", nif: "500 000 000" } });
    const b = invoice({ id: "b", supplier: { id: null, name: "X", nif: "500000000" } });
    const c = invoice({ id: "c", supplier: { id: "sup-2", name: "Outro", nif: "999999990" } });
    const out = linkDuplicates([a, b, c]);
    expect(out.map((i) => i.duplicateOf ?? null)).toEqual(["b", "a", null]);
  });

  it("mesma data e total com outro número → possível duplicada; nota de crédito com o mesmo valor não", () => {
    const a = invoice({ id: "a", number: "FT A/1" });
    const b = invoice({ id: "b", number: "FT A/7" });
    const nc = invoice({ id: "nc", number: "NC A/1", documentType: "credit_note" });
    const out = linkDuplicates([a, b, nc]);
    expect(out.map((i) => i.possibleDuplicateOf)).toEqual(["b", "a", null]);
    expect(out.map((i) => i.duplicateOf ?? null)).toEqual([null, null, null]);
  });

  it("sem par na lista, mantém o aviso do servidor; fatura única fica igual", () => {
    const flagged = invoice({ id: "a", possibleDuplicateOf: "?" });
    const alone = invoice({ id: "z", number: "FT Z/1", totalCents: 5_000 });
    const [f, z] = linkDuplicates([flagged, alone]);
    expect(f!.possibleDuplicateOf).toBe("?");
    expect(z).toBe(alone);
  });

  it("repetida bloqueia confirmar (o servidor recusaria) e nunca se confirma sozinha", () => {
    const dup = invoice({ duplicateOf: "outra" });
    expect(reviewIssues(dup).find((i) => i.kind === "duplicate")).toMatchObject({ blocking: true });
    expect(canAutoConfirm(dup, true)).toBe(false);
    // Numa já confirmada (dados antigos) só avisa: editar não fica bloqueado.
    expect(reviewIssues(invoice({ duplicateOf: "outra", reviewStatus: "confirmed" })).find((i) => i.kind === "duplicate")).toMatchObject({ blocking: false });
  });
});
