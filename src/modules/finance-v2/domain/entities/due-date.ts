/**
 * Vencimento como alerta (decisão de 2026-12-01): em Faturas o vencimento aparece sempre, relativo e
 * com cor; «A pagar» continua a ser o sítio principal dos vencimentos. Datas YYYY-MM-DD.
 */

export const SOON_DAYS = 7;

export type DueUrgency =
  | { kind: "none" }
  | { kind: "overdue"; days: number }
  | { kind: "soon"; days: number }
  | { kind: "later"; days: number };

function daysUntil(fromYmd: string, toYmd: string): number {
  const a = Date.UTC(+fromYmd.slice(0, 4), +fromYmd.slice(5, 7) - 1, +fromYmd.slice(8, 10));
  const b = Date.UTC(+toYmd.slice(0, 4), +toYmd.slice(5, 7) - 1, +toYmd.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** `stillOpen = false` (já paga) → sem urgência: o vencimento é só informação. */
export function dueUrgency(dueDate: string | null, today: string, stillOpen = true): DueUrgency {
  if (!dueDate || !stillOpen) return { kind: "none" };
  const days = daysUntil(today, dueDate);
  if (days < 0) return { kind: "overdue", days: -days };
  if (days <= SOON_DAYS) return { kind: "soon", days };
  return { kind: "later", days };
}

export function dueLabel(u: DueUrgency): string | null {
  switch (u.kind) {
    case "overdue":
      return u.days === 1 ? "venceu ontem" : `venceu há ${u.days} dias`;
    case "soon":
      return u.days === 0 ? "vence hoje" : u.days === 1 ? "vence amanhã" : `vence em ${u.days} dias`;
    default:
      return null;
  }
}

/** Urgente = vencida ou a vencer nos próximos 7 dias. */
export function isUrgent(u: DueUrgency): boolean {
  return u.kind === "overdue" || u.kind === "soon";
}

/**
 * Ordem de «Por rever»: primeiro as urgentes (a que vence mais cedo à frente), depois as restantes
 * pela data da fatura, mais recentes primeiro. Uma fatura por rever ainda não entrou em «A pagar».
 */
export function sortByUrgency<T extends { dueDate: string | null; issueDate: string }>(items: readonly T[], today: string): T[] {
  return [...items].sort((a, b) => {
    const ua = isUrgent(dueUrgency(a.dueDate, today));
    const ub = isUrgent(dueUrgency(b.dueDate, today));
    if (ua !== ub) return ua ? -1 : 1;
    if (ua && ub) return a.dueDate!.localeCompare(b.dueDate!);
    return b.issueDate.localeCompare(a.issueDate);
  });
}
