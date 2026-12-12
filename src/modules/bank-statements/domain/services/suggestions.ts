import type { ClassifyMovementPayload, MonthlyEntityMatchSuggestionDTO, MonthlyOccurrenceMatchSuggestionDTO, MovementCandidateDTO, RepeatJustificationSuggestionDTO } from "../entities/bank-statement.ts";

/** Abaixo disto não é sugestão (decisão do utilizador 2026-10-26: «abaixo de 70% não interessa»; mesmo valor que o backend). */
export const SUGGESTION_MIN_CONFIDENCE = 0.7;

/**
 * Sugestão «forte»: o nome do fornecedor E o valor batem e a confiança é ≥ 70%. Só estas aparecem como
 * sugestão (separador «Sugestões» já vem filtrado do backend; aqui, as «Sugestões automáticas» do painel).
 * Os outros candidatos continuam acessíveis pela pesquisa manual.
 */
export function isStrongCandidate(c: Pick<MovementCandidateDTO, "confidence" | "nameMatched" | "amountMatched">): boolean {
  return c.confidence >= SUGGESTION_MIN_CONFIDENCE && c.nameMatched === true && c.amountMatched === true;
}

/**
 * F4 (D5): a fatura paga à mão que espera por ESTE movimento (valor a ≤ 1 €). Classificar o movimento
 * «sem fatura» deixava-a por confirmar para sempre — o painel avisa antes. A de maior confiança.
 */
export function awaitingPaymentMatch(candidates: readonly MovementCandidateDTO[]): MovementCandidateDTO | null {
  const hits = candidates.filter((c) => c.entityType === "invoice" && c.awaitingBankConfirmation === true && c.amountMatched === true);
  return hits.sort((a, b) => b.confidence - a.confidence)[0] ?? null;
}

/** Um pedido de conciliação (o mesmo que o painel envia) para uma sugestão de fatura/conta a pagar. */
export interface BulkReconcileItem {
  movementId: string;
  amountCents: number;
  entityLinks: Array<{ entityType: "invoice" | "payable_entry"; entityId: string; allocatedAmountCents: number; supplierId: string | null }>;
}

/**
 * «Conciliar todas»: transforma as sugestões de faturas/contas a pagar nos pedidos de conciliação, como se
 * cada uma fosse confirmada no painel — o valor associado é o saldo em aberto do documento, limitado ao
 * valor do movimento. Sugestões cujo movimento não está no mês são ignoradas.
 */
export function bulkReconcileItems(
  suggestions: Pick<MonthlyEntityMatchSuggestionDTO, "movementId" | "entityType" | "entityId" | "openBalanceCents" | "supplierId">[],
  movementAmounts: ReadonlyMap<string, number>,
): BulkReconcileItem[] {
  return suggestions.flatMap((s) => {
    const amount = movementAmounts.get(s.movementId);
    if (amount === undefined) return [];
    return [{
      movementId: s.movementId,
      amountCents: amount,
      entityLinks: [{ entityType: s.entityType, entityId: s.entityId, allocatedAmountCents: Math.min(s.openBalanceCents, amount), supplierId: s.supplierId }],
    }];
  });
}

/**
 * Classificação a enviar para uma sugestão de recorrência (como no painel «Justificar despesa → Contrato /
 * Recorrência»): liga o movimento à ocorrência — o backend deixa-a paga — e herda a categoria da recorrência.
 */
export function occurrenceClassification(s: MonthlyOccurrenceMatchSuggestionDTO): ClassifyMovementPayload {
  return {
    justificationType: "contrato_recorrencia",
    matchedEntityType: "recurrence_occurrence",
    matchedEntityId: s.occurrenceId,
    ...(s.costCenterGroupId && { costCenterGroupId: s.costCenterGroupId }),
    ...(s.costCenterCategoryId && { costCenterCategoryId: s.costCenterCategoryId }),
    ...(s.supplierId && { supplierId: s.supplierId }),
    ...(s.vatRate != null && { vatRate: s.vatRate, vatIncluded: s.vatIncluded ?? true }),
  };
}

/** «Segura» (2026-12-06): a partir daqui o «Confirmar» aplica com um clique; abaixo, abre o painel preenchido. */
export const SAFE_CONFIDENCE = 0.9;

/**
 * A sugestão do mês de um movimento, com o que o «Confirmar» faz (decisão do utilizador 2026-12-06: um
 * clique só nas SEGURAS). Fatura/conta a pagar e recorrência têm confiança; a «repetir classificação» não
 * tem (não há como saber se é segura) → nunca é de um clique. Prioridade igual à do servidor: fatura →
 * recorrência → repetir classificação (o servidor só dá uma por movimento).
 */
export type MonthSuggestion =
  | { kind: "entity"; confidence: number; safe: boolean; title: string; s: MonthlyEntityMatchSuggestionDTO }
  | { kind: "occurrence"; confidence: number; safe: boolean; title: string; s: MonthlyOccurrenceMatchSuggestionDTO }
  | { kind: "repeat"; confidence: null; safe: false; title: string; s: RepeatJustificationSuggestionDTO };

export function suggestionFor(
  movementId: string,
  list: { entityMatches: MonthlyEntityMatchSuggestionDTO[]; occurrenceMatches?: MonthlyOccurrenceMatchSuggestionDTO[]; repeatJustifications: RepeatJustificationSuggestionDTO[] } | undefined,
  justificationLabel: (type: string) => string = (t) => t,
): MonthSuggestion | null {
  if (!list) return null;
  const e = list.entityMatches.find((x) => x.movementId === movementId);
  if (e) return { kind: "entity", confidence: e.confidence, safe: e.confidence >= SAFE_CONFIDENCE, title: e.entityLabel, s: e };
  const o = (list.occurrenceMatches ?? []).find((x) => x.movementId === movementId);
  if (o) return { kind: "occurrence", confidence: o.confidence, safe: o.confidence >= SAFE_CONFIDENCE, title: `${o.recurrenceName} · ${o.period}`, s: o };
  const r = list.repeatJustifications.find((x) => x.movementId === movementId);
  if (r) {
    const day = r.sourceDate.split("-").reverse().join("/");
    const title = r.kind === "refund" ? `Devolução de ${r.sourceDescription} (${day})` : `Como em ${day}: ${justificationLabel(r.justificationType)}`;
    return { kind: "repeat", confidence: null, safe: false, title, s: r };
  }
  return null;
}

/** As seguras do mês, separadas como as gravações de «Conciliar todas» (faturas e recorrências). */
export function safeSuggestions(
  list: { entityMatches: MonthlyEntityMatchSuggestionDTO[]; occurrenceMatches?: MonthlyOccurrenceMatchSuggestionDTO[] } | undefined,
  pendingIds: ReadonlySet<string>,
): { entities: MonthlyEntityMatchSuggestionDTO[]; occurrences: MonthlyOccurrenceMatchSuggestionDTO[] } {
  return {
    entities: (list?.entityMatches ?? []).filter((x) => x.confidence >= SAFE_CONFIDENCE && pendingIds.has(x.movementId)),
    occurrences: (list?.occurrenceMatches ?? []).filter((x) => x.confidence >= SAFE_CONFIDENCE && pendingIds.has(x.movementId)),
  };
}
