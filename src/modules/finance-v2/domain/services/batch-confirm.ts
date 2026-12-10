import type { FinanceInvoice } from "../entities/invoice.ts";
import { hasOnlyQrBaseLines, linesTargetCents, reviewIssues } from "./review.ts";

/**
 * «Rever todas» (antes «Confirmar as prontas», pedido de 2026-12-06; renomeado a 2026-12-10): confirmar de uma vez as faturas por rever que não
 * precisam de olhos. Mais exigente do que a etiqueta «Pronta» da lista (que aceita a categoria geral da
 * fatura mesmo com linhas por classificar — ex.: Makro mista Nº 158, que iria toda para Ingredientes).
 * As mesmas ideias da confirmação automática do servidor: valores certificados (QR da AT), fornecedor
 * conhecido, cada linha com categoria e nenhum aviso.
 */
export type BatchExclusion =
  | "not_to_review"
  | "not_qr"
  | "new_supplier"
  | "issues"
  | "lines_uncategorized"
  | "lines_pending"
  | "lines_not_read";

export const BATCH_EXCLUSION_LABEL: Record<BatchExclusion, string> = {
  not_to_review: "já não está por rever",
  not_qr: "foi lida pela IA (não pelo QR da AT nem pelo modelo do fornecedor)",
  new_supplier: "fornecedor novo",
  issues: "tem avisos ou algo a corrigir",
  lines_uncategorized: "há linhas sem categoria",
  lines_pending: "as linhas ainda se estão a ler",
  lines_not_read: "só tem os totais do QR e o fornecedor compra de várias categorias",
};

/** Mínimo de faturas confirmadas para confiar que um fornecedor é sempre da mesma categoria (como no servidor). */
const MIN_HISTORY = 3;

/** Categorias de uma fatura confirmada: as das linhas, ou a da fatura quando as linhas não as têm. */
function categoriesOf(inv: FinanceInvoice): string[] {
  const fromLines = inv.lines.map((l) => l.categoryId).filter((c): c is string => c !== null);
  return fromLines.length ? fromLines : inv.categoryId ? [inv.categoryId] : [];
}

/** O fornecedor tem ≥3 faturas confirmadas e todas na mesma categoria (espelha `supplierNeedsLines`). */
export function supplierHasSingleCategory(supplierId: string, invoices: readonly FinanceInvoice[]): boolean {
  const confirmed = invoices.filter((i) => i.reviewStatus === "confirmed" && i.supplier.id === supplierId);
  if (confirmed.length < MIN_HISTORY) return false;
  return new Set(confirmed.flatMap(categoriesOf)).size === 1;
}

/**
 * Porque é que esta fatura NÃO entra no lote (null = entra). `pendingLines` = faturas com linhas ainda a
 * ler em segundo plano; `all` = todas as faturas carregadas (histórico do fornecedor).
 */
export function batchExclusion(inv: FinanceInvoice, ctx: { pendingLines: ReadonlySet<string>; all: readonly FinanceInvoice[] }): BatchExclusion | null {
  if (inv.reviewStatus !== "to_review") return "not_to_review";
  // 100% pronta = lida sem IA: pelo QR da AT ou pelo modelo do fornecedor (que só é aceite se fechar ao cêntimo).
  if (inv.readSource !== "qr_at" && inv.readSource !== "layout") return "not_qr";
  if (!inv.supplier.id) return "new_supplier";
  if (ctx.pendingLines.has(inv.id)) return "lines_pending";
  if (reviewIssues(inv).length > 0) return "issues";
  if (inv.lines.length === 0 ? !inv.categoryId : inv.lines.some((l) => l.categoryId === null)) return "lines_uncategorized";
  // Só as bases do QR por taxa (linhas por ler): só vale para um fornecedor de uma categoria.
  if (hasOnlyQrBaseLines(inv) && !supplierHasSingleCategory(inv.supplier.id, ctx.all)) return "lines_not_read";
  return null;
}

/** Quanto vai para cada categoria (para o utilizador ver, no lote, o que confirma). */
export function categoryBreakdown(inv: FinanceInvoice): Array<{ categoryId: string; cents: number }> {
  const by = new Map<string, number>();
  if (inv.lines.length === 0) {
    if (inv.categoryId) by.set(inv.categoryId, linesTargetCents(inv));
  } else {
    for (const l of inv.lines) if (l.categoryId) by.set(l.categoryId, (by.get(l.categoryId) ?? 0) + l.totalCents);
  }
  return [...by].map(([categoryId, cents]) => ({ categoryId, cents })).sort((a, b) => b.cents - a.cents);
}
