import type { PaymentMethod } from "../entities/payment-state.ts";
import { supplierKeyOf, type PayableItem } from "./payables.ts";

/**
 * «Registar pagamento» em lote (Q7, Q11–Q13 do grilling de «A pagar»): uma ou várias linhas, valor
 * parcial (nunca acima do que falta), notas de crédito do mesmo fornecedor incluídas → paga-se o
 * líquido. Uma transferência para tudo só do mesmo fornecedor.
 */

export interface BatchPaymentCommand {
  lines: Array<{ kind: "invoice" | "occurrence" | "commitment"; sourceId: string; amountCents: number }>;
  creditNoteIds: string[];
  method: PaymentMethod;
  /** YYYY-MM-DD */
  date: string;
  /** `single`: espera-se um só movimento com a soma (documento de pagamento, ADR-0041). */
  mode: "single" | "each";
}

export interface PlannedLine {
  kind: "invoice" | "occurrence" | "commitment";
  sourceId: string;
  /** O que fica pago nesta linha (dinheiro + compensação). */
  amountCents: number;
  /** Parte coberta por notas de crédito. */
  compensatedCents: number;
  /** Parte paga em dinheiro. */
  moneyCents: number;
  /** A linha fica sem nada em falta. */
  settlesAll: boolean;
}

export interface BatchPlan {
  lines: PlannedLine[];
  credits: Array<{ sourceId: string; appliedCents: number }>;
  grossCents: number;
  creditCents: number;
  netCents: number;
}

export type BatchResult = { ok: true; plan: BatchPlan } | { ok: false; problems: string[] };

export function planBatchPayment(items: readonly PayableItem[], cmd: BatchPaymentCommand): BatchResult {
  const problems: string[] = [];
  const byKey = new Map(items.map((i) => [i.key, i]));
  if (cmd.lines.length === 0) problems.push("Escolha pelo menos um documento.");
  if (!cmd.date) problems.push("Falta a data do pagamento.");

  const found = cmd.lines.map((l) => ({ l, item: byKey.get(`${l.kind}:${l.sourceId}`) }));
  for (const { l, item } of found) {
    if (!item || item.openCents <= 0) {
      problems.push("Um dos documentos já não tem valor em dívida.");
      continue;
    }
    if (!(Number.isInteger(l.amountCents) && l.amountCents > 0)) problems.push(`${item.reference}: o valor tem de ser maior que zero.`);
    else if (l.amountCents > item.openCents) problems.push(`${item.reference}: não se pode pagar mais do que falta.`);
  }

  const suppliers = new Set(found.filter((f) => f.item).map((f) => supplierKeyOf(f.item!)));
  if (cmd.mode === "single" && suppliers.size > 1) problems.push("Uma só transferência só para documentos do mesmo fornecedor.");

  const credits = cmd.creditNoteIds.map((id) => byKey.get(`credit_note:${id}`));
  if (credits.length > 0) {
    if (credits.some((c) => !c || c.openCents <= 0)) problems.push("Uma das notas de crédito já não tem valor por aplicar.");
    else if (suppliers.size !== 1 || credits.some((c) => !suppliers.has(supplierKeyOf(c!)))) problems.push("As notas de crédito só se aplicam a faturas do mesmo fornecedor.");
    else if (!found.some((f) => f.l.kind === "invoice")) problems.push("As notas de crédito aplicam-se a faturas.");
  }
  if (problems.length) return { ok: false, problems };

  // Distribui o crédito pelas faturas, pela ordem da lista.
  let creditLeft = credits.reduce((s, c) => s + c!.openCents, 0);
  const lines: PlannedLine[] = found.map(({ l, item }) => {
    const compensated = l.kind === "invoice" ? Math.min(creditLeft, l.amountCents) : 0;
    creditLeft -= compensated;
    return { kind: l.kind, sourceId: l.sourceId, amountCents: l.amountCents, compensatedCents: compensated, moneyCents: l.amountCents - compensated, settlesAll: l.amountCents === item!.openCents };
  });
  let toApply = lines.reduce((s, l) => s + l.compensatedCents, 0);
  const applied = credits.map((c) => {
    const use = Math.min(toApply, c!.openCents);
    toApply -= use;
    return { sourceId: c!.sourceId, appliedCents: use };
  }).filter((c) => c.appliedCents > 0);

  const gross = lines.reduce((s, l) => s + l.amountCents, 0);
  const credit = applied.reduce((s, c) => s + c.appliedCents, 0);
  return { ok: true, plan: { lines, credits: applied, grossCents: gross, creditCents: credit, netCents: gross - credit } };
}
