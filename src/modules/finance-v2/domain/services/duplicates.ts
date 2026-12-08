import type { FinanceInvoice } from "../entities/invoice.ts";
import { normalizeNif } from "./review.ts";

const supplierKey = (i: FinanceInvoice): string | null => i.supplier.id ?? normalizeNif(i.supplier.nif);
const numberKey = (i: FinanceInvoice): string => i.number.trim().toUpperCase();

/**
 * Liga cada fatura à outra de que é (possível) duplicada, para o ecrã dizer QUAL é e oferecer apagar
 * (2026-12-06). As mesmas regras do servidor (`duplicate-detection.ts`):
 * - `duplicateOf`: mesmo fornecedor e mesmo número (a mesma fatura carregada duas vezes);
 * - `possibleDuplicateOf`: mesmo fornecedor, data, total e tipo com outro número (número mal lido).
 * Aponta para a mais antiga do grupo (ou, nessa, para a seguinte). Um aviso do servidor sem par na
 * lista carregada mantém-se ("?").
 */
export function linkDuplicates(invoices: FinanceInvoice[]): FinanceInvoice[] {
  const byNumber = new Map<string, FinanceInvoice[]>();
  const byTotal = new Map<string, FinanceInvoice[]>();
  for (const inv of invoices) {
    const s = supplierKey(inv);
    if (!s) continue;
    if (numberKey(inv)) push(byNumber, `${s}::${numberKey(inv)}`, inv);
    if (inv.totalCents) push(byTotal, `${s}::${inv.issueDate}::${inv.totalCents}::${inv.documentType}`, inv);
  }
  const sameNumber = partners(byNumber.values(), () => true);
  const sameTotal = partners(byTotal.values(), (group) => new Set(group.map(numberKey)).size > 1, (a, b) => numberKey(a) !== numberKey(b));
  return invoices.map((inv) => {
    const dup = sameNumber.get(inv.id) ?? null;
    const possible = sameTotal.get(inv.id) ?? (inv.possibleDuplicateOf ? inv.possibleDuplicateOf : null);
    if (dup === (inv.duplicateOf ?? null) && possible === inv.possibleDuplicateOf) return inv;
    return { ...inv, duplicateOf: dup, possibleDuplicateOf: possible };
  });
}

function push(map: Map<string, FinanceInvoice[]>, key: string, inv: FinanceInvoice) {
  map.set(key, [...(map.get(key) ?? []), inv]);
}

const older = (a: FinanceInvoice, b: FinanceInvoice) => a.origin.at.localeCompare(b.origin.at) || (a.entryNumber ?? 0) - (b.entryNumber ?? 0);

function partners(groups: Iterable<FinanceInvoice[]>, isDuplicateGroup: (g: FinanceInvoice[]) => boolean, eligible: (a: FinanceInvoice, b: FinanceInvoice) => boolean = () => true): Map<string, string> {
  const out = new Map<string, string>();
  for (const group of groups) {
    if (group.length < 2 || !isDuplicateGroup(group)) continue;
    const sorted = [...group].sort(older);
    for (const inv of sorted) {
      const other = sorted.find((o) => o.id !== inv.id && eligible(inv, o));
      if (other) out.set(inv.id, other.id);
    }
  }
  return out;
}
