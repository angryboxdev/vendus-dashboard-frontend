import type { FinanceInvoice } from "../entities/invoice.ts";
import type { RecurrenceContract, RecurrenceDraft, RecurrenceKind } from "../entities/recurrence.ts";

/**
 * Formulário das recorrências no novo desenho (fase 2, 2026-12-06): validação com as mesmas regras do
 * servidor (ditas antes de gravar), salários e «Tornar recorrente» a partir de uma fatura. Funções puras.
 */

/** «Salários», «Vencimentos», «Ordenados» (grupo ou subcategoria): o beneficiário é um colaborador. */
export function isSalaryCategoryName(name: string | null | undefined): boolean {
  if (!name) return false;
  const n = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return /\b(salario|vencimento|ordenado)s?\b/.test(n);
}

export function isSalaryDraft(d: Pick<RecurrenceDraft, "kind">, categoryName: string | null, groupName: string | null): boolean {
  return d.kind === "payroll" || isSalaryCategoryName(categoryName) || isSalaryCategoryName(groupName);
}

/** Problemas que o servidor recusaria (por ordem do formulário). Vazio = pode gravar. */
export function validateRecurrenceDraft(d: RecurrenceDraft, mode: "create" | "edit"): string[] {
  const out: string[] = [];
  if (!d.name.trim()) out.push("Dê um nome à recorrência (ex.: «Renda da loja»).");
  if (!d.payeeName.trim()) out.push(d.kind === "payroll" ? "Escolha o colaborador." : "Escolha ou escreva o fornecedor.");
  if (!(d.estimatedCents > 0)) out.push("O valor previsto tem de ser maior que zero.");
  if (!Number.isInteger(d.dayOfMonth) || d.dayOfMonth < 1 || d.dayOfMonth > 31) out.push("O dia de pagamento vai de 1 a 31.");
  if (mode === "create" && !d.startDate) out.push("Diga a partir de quando começa.");
  if (d.endDate && d.startDate && d.endDate < d.startDate) out.push("O fim tem de ser depois do início.");
  if (d.vat.mode !== "exempt" && !(d.vat.rate >= 0 && d.vat.rate <= 100)) out.push("A taxa de IVA vai de 0 a 100 %.");
  return out;
}

const firstOfNextMonth = (ymd: string) => new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7), 1)).toISOString().slice(0, 10);

/** Um formulário vazio (nova recorrência): começa no dia 1 do mês seguinte. */
export function emptyRecurrenceDraft(today: string): RecurrenceDraft {
  return {
    name: "", supplierId: null, payeeName: "", employeeId: null, kind: "fixed_contract", categoryId: null, estimatedCents: 0,
    dayOfMonth: 1, startDate: firstOfNextMonth(today), endDate: null, paymentMethod: "transfer", requiresInvoice: false,
    paymentPeriodOffset: 0, vat: { mode: "exempt" }, notes: "",
  };
}

/** O formulário de uma recorrência que já existe (editar). */
export function draftFromContract(c: RecurrenceContract): RecurrenceDraft {
  return {
    name: c.name, supplierId: c.supplierId, payeeName: c.payeeName, employeeId: c.employeeId ?? null, kind: c.kind, categoryId: c.categoryId,
    estimatedCents: c.estimatedCents, dayOfMonth: c.dayOfMonth, startDate: c.startDate, endDate: c.plannedEndDate ?? null,
    paymentMethod: c.paymentMethod ?? "transfer", requiresInvoice: c.requiresInvoice, paymentPeriodOffset: c.paymentPeriodOffset ?? 0,
    vat: c.vat ?? { mode: "exempt" }, notes: c.notes ?? "",
  };
}

/**
 * «Tornar recorrente» a partir de uma fatura (renda, internet, contabilidade…): o fornecedor, a
 * categoria (a da fatura ou a da maior linha), o valor com IVA, o dia do vencimento (ou da fatura) e
 * «precisa de fatura». Começa no mês seguinte — esta fatura já é a deste mês.
 */
export function draftFromInvoice(inv: FinanceInvoice, today: string): RecurrenceDraft {
  const main = [...inv.lines].filter((l) => l.categoryId).sort((a, b) => b.totalCents - a.totalCents)[0];
  const day = +(inv.dueDate ?? inv.issueDate).slice(8, 10);
  const kind: RecurrenceKind = "recurring_service";
  return {
    ...emptyRecurrenceDraft(today),
    name: inv.supplier.name,
    supplierId: inv.supplier.id,
    payeeName: inv.supplier.name,
    kind,
    categoryId: inv.categoryId ?? main?.categoryId ?? null,
    estimatedCents: Math.abs(inv.totalCents),
    dayOfMonth: Math.min(Math.max(day, 1), 31),
    startDate: firstOfNextMonth(inv.issueDate > today ? inv.issueDate : today),
    requiresInvoice: true,
    vat: { mode: "included", rate: 23 },
  };
}
