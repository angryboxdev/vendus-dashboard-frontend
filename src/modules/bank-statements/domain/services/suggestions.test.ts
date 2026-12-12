import { describe, expect, it } from "vitest";
import type { MovementCandidateDTO } from "../entities/bank-statement.ts";
import { awaitingPaymentMatch, isStrongCandidate, safeSuggestions, suggestionFor } from "./suggestions.ts";

describe("isStrongCandidate", () => {
  it("needs name, amount and ≥ 70%", () => {
    expect(isStrongCandidate({ confidence: 0.8, nameMatched: true, amountMatched: true })).toBe(true);
    expect(isStrongCandidate({ confidence: 0.69, nameMatched: true, amountMatched: true })).toBe(false);
    expect(isStrongCandidate({ confidence: 0.95, nameMatched: false, amountMatched: true })).toBe(false);
    expect(isStrongCandidate({ confidence: 0.95, nameMatched: true, amountMatched: false })).toBe(false);
  });

  it("older API without the flags never counts as a suggestion", () => {
    expect(isStrongCandidate({ confidence: 1 })).toBe(false);
  });
});

describe("bulkReconcileItems", () => {
  it("um pedido por sugestão, com o saldo em aberto limitado ao valor do movimento; ignora movimentos fora do mês", async () => {
    const { bulkReconcileItems } = await import("./suggestions.ts");
    const items = bulkReconcileItems(
      [
        { movementId: "m1", entityType: "invoice", entityId: "i1", openBalanceCents: 21_047, supplierId: "s1" },
        { movementId: "m2", entityType: "invoice", entityId: "i2", openBalanceCents: 50_000, supplierId: null },
        { movementId: "fora", entityType: "payable_entry", entityId: "p1", openBalanceCents: 100, supplierId: null },
      ],
      new Map([["m1", 21_047], ["m2", 36_777]]),
    );
    expect(items).toEqual([
      { movementId: "m1", amountCents: 21_047, entityLinks: [{ entityType: "invoice", entityId: "i1", allocatedAmountCents: 21_047, supplierId: "s1" }] },
      { movementId: "m2", amountCents: 36_777, entityLinks: [{ entityType: "invoice", entityId: "i2", allocatedAmountCents: 36_777, supplierId: null }] },
    ]);
  });
});

describe("occurrenceClassification", () => {
  it("liga à ocorrência como Contrato/Recorrência e herda a categoria", async () => {
    const { occurrenceClassification } = await import("./suggestions.ts");
    expect(
      occurrenceClassification({
        movementId: "m1", occurrenceId: "occ-9", recurrenceName: "Salário — Colaborador Exemplo", supplierName: "Colaborador Exemplo", period: "2026-09",
        amountCents: 135_000, confidence: 0.95, supplierId: null, costCenterGroupId: "g", costCenterCategoryId: "c", vatRate: null, vatIncluded: null,
      }),
    ).toEqual({ justificationType: "contrato_recorrencia", matchedEntityType: "recurrence_occurrence", matchedEntityId: "occ-9", costCenterGroupId: "g", costCenterCategoryId: "c" });
  });
});

describe("«Confirmar» de um clique só nas seguras (2026-12-06)", () => {
  // Dados fictícios.
  const entity = (movementId: string, confidence: number) => ({ movementId, entityType: "invoice" as const, entityId: `inv-${movementId}`, entityLabel: `FT ${movementId}`, amountCents: 1_000, openBalanceCents: 1_000, supplierId: "s1", confidence });
  const occ = (movementId: string, confidence: number) => ({ movementId, occurrenceId: `o-${movementId}`, recurrenceName: "Segurança", supplierName: "Segurança Exemplo", period: "2026-11", amountCents: 14_883, supplierId: null, costCenterGroupId: null, costCenterCategoryId: null, vatRate: null, vatIncluded: null, confidence });
  const repeat = (movementId: string) => ({ movementId, sourceMovementId: "x", sourceDescription: "MDB", sourceDate: "2026-10-06", justificationType: "taxa_bancaria", costCenterGroupId: null, costCenterCategoryId: null, supplierId: null, notes: null, riskLevel: "low", vatRate: null, vatIncluded: null });
  const list = { entityMatches: [entity("m1", 0.95), entity("m2", 0.8)], occurrenceMatches: [occ("m3", 0.92), occ("m4", 0.7)], repeatJustifications: [repeat("m5")] } as never;

  it("fatura e recorrência: segura a partir de 90 %; repetir classificação nunca é de um clique", () => {
    expect(suggestionFor("m1", list)).toMatchObject({ kind: "entity", safe: true, title: "FT m1" });
    expect(suggestionFor("m2", list)).toMatchObject({ kind: "entity", safe: false });
    expect(suggestionFor("m3", list)).toMatchObject({ kind: "occurrence", safe: true, title: "Segurança · 2026-11" });
    expect(suggestionFor("m5", list, () => "Taxa bancária")).toMatchObject({ kind: "repeat", safe: false, confidence: null, title: "Como em 06/10/2026: Taxa bancária" });
    expect(suggestionFor("m9", list)).toBeNull();
  });

  it("as seguras do mês, só dos movimentos ainda por conciliar", () => {
    const out = safeSuggestions(list, new Set(["m1", "m3", "m4"]));
    expect(out.entities.map((x) => x.movementId)).toEqual(["m1"]);
    expect(out.occurrences.map((x) => x.movementId)).toEqual(["m3"]);
  });
});

describe("Devoluções (2026-12-07)", () => {
  it("a sugestão de devolução diz de que gasto é e nunca é de um clique", () => {
    // Dados fictícios.
    const list = {
      entityMatches: [],
      repeatJustifications: [{
        movementId: "r1", sourceMovementId: "dd", sourceDescription: "DD Seguradora Exemplo", sourceDate: "2026-09-07", justificationType: "devolucao",
        costCenterGroupId: "g", costCenterCategoryId: "c", supplierId: null, notes: null, riskLevel: "low", vatRate: null, vatIncluded: null, kind: "refund",
      }],
    } as never;
    expect(suggestionFor("r1", list)).toMatchObject({ kind: "repeat", safe: false, title: "Devolução de DD Seguradora Exemplo (07/09/2026)" });
  });
});

describe("awaitingPaymentMatch (F4, D5)", () => {
  const cand = (o: Partial<MovementCandidateDTO>): MovementCandidateDTO => ({
    entityType: "invoice", entityId: "i1", entityLabel: "Fornecedor — FT 1", supplierId: null, amountCents: 1000, openBalanceCents: 1000,
    date: "2026-12-02", confidence: 0.8, amountMatched: true, ...o,
  });
  it("só a fatura à espera de confirmação com o valor certo; a de maior confiança", () => {
    expect(awaitingPaymentMatch([cand({})])).toBeNull();
    expect(awaitingPaymentMatch([cand({ awaitingBankConfirmation: true, amountMatched: false })])).toBeNull();
    const best = cand({ entityId: "i3", awaitingBankConfirmation: true, confidence: 0.9 });
    expect(awaitingPaymentMatch([cand({ entityId: "i2", awaitingBankConfirmation: true, confidence: 0.6 }), best])).toBe(best);
  });
});
