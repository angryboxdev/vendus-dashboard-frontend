import type { FinanceInvoice } from "../entities/invoice.ts";

/**
 * Lista «Todas» das faturas (pedido do utilizador, 2026-12-04): ordenar por qualquer coluna e encontrar
 * o que acabou de ser lançado. O número de lançamento (sequencial, do servidor) dá a ordem de entrada;
 * sem ele (dados antigos do protótipo), a data de entrada na app.
 * Funções puras.
 */

export type InvoiceSortKey = "launched" | "supplier" | "number" | "issueDate" | "dueDate" | "total";
export type SortDir = "asc" | "desc";
/** Por que data se filtra o período: a da fatura (por defeito) ou a do lançamento. */
export type PeriodBasis = "issue" | "launched";

/** Data (YYYY-MM-DD) usada para o período. */
export function periodDate(inv: FinanceInvoice, basis: PeriodBasis): string {
  return basis === "launched" ? inv.origin.at.slice(0, 10) : inv.issueDate;
}

/** Ao escolher uma coluna, a primeira direção é a mais útil: textos A→Z, datas e valores do mais recente/maior. */
export function defaultDir(key: InvoiceSortKey): SortDir {
  return key === "supplier" || key === "number" ? "asc" : "desc";
}

const text = (a: string, b: string) => a.localeCompare(b, "pt", { sensitivity: "base", numeric: true });

function compareBy(key: InvoiceSortKey, a: FinanceInvoice, b: FinanceInvoice): number {
  switch (key) {
    case "launched":
      if (a.entryNumber != null && b.entryNumber != null) return a.entryNumber - b.entryNumber;
      return a.origin.at.localeCompare(b.origin.at);
    case "supplier":
      return text(a.supplier.name, b.supplier.name);
    case "number":
      return text(a.number, b.number);
    case "issueDate":
      return a.issueDate.localeCompare(b.issueDate);
    case "dueDate":
      // Sem vencimento fica sempre no fim.
      if (!a.dueDate || !b.dueDate) return a.dueDate ? -1 : b.dueDate ? 1 : 0;
      return a.dueDate.localeCompare(b.dueDate);
    case "total":
      return a.totalCents - b.totalCents;
  }
}

/** Ordena (cópia). Desempate estável: lançamento mais recente primeiro, depois o id. */
export function sortInvoices<T extends { invoice: FinanceInvoice }>(rows: readonly T[], key: InvoiceSortKey, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((x, y) => {
    const a = x.invoice;
    const b = y.invoice;
    if (key === "dueDate" && (!a.dueDate || !b.dueDate)) {
      const c = compareBy(key, a, b);
      if (c !== 0) return c;
    } else {
      const c = compareBy(key, a, b) * sign;
      if (c !== 0) return c;
    }
    return b.origin.at.localeCompare(a.origin.at) || a.id.localeCompare(b.id);
  });
}
