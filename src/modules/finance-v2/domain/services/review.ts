import type { FinanceInvoice, InvoiceField, Supplier } from "../entities/invoice.ts";

/**
 * Regras da revisão em ecrã inteiro (Q20/Q21): que campos pedem atenção, quando abrir o «Detalhe»
 * sozinho, o que impede confirmar e quando a confirmação pode ser automática (Q12c).
 */

export type ReviewIssueKind = "missing" | "low_confidence" | "mismatch" | "duplicate" | "identity";

export interface ReviewIssue {
  field: InvoiceField | "lines";
  kind: ReviewIssueKind;
  message: string;
  /** Impede «Confirmar». */
  blocking: boolean;
}

const FIELD_LABEL: Record<InvoiceField, string> = {
  supplier: "Fornecedor",
  number: "Número",
  issueDate: "Data",
  dueDate: "Vencimento",
  total: "Total",
  vat: "IVA",
  category: "Categoria",
};

const eur = (cents: number) =>
  (cents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });

/** Há linhas lidas sem categoria (as acrescentadas para acertar o total são do utilizador)? */
export function hasLinesToCategorize(invoice: Pick<FinanceInvoice, "lines" | "reviewStatus">): boolean {
  return invoice.reviewStatus === "to_review" && invoice.lines.some((l) => l.categoryId === null && !l.addedToReconcile && l.description.trim() !== "");
}

/**
 * Junta as categorias sugeridas pelo servidor ao rascunho local: só nas linhas que continuam sem
 * categoria — o que o utilizador entretanto escolheu fica (2026-12-06).
 */
export function mergeSuggestedCategories<T extends Pick<FinanceInvoice, "lines">>(invoice: T, suggestions: ReadonlyArray<{ lineId: string; categoryId: string }>): T {
  if (!suggestions.length) return invoice;
  const by = new Map(suggestions.map((s) => [s.lineId, s.categoryId]));
  let changed = false;
  const lines = invoice.lines.map((l) => {
    const cat = by.get(l.id);
    if (!cat || l.categoryId !== null) return l;
    changed = true;
    return { ...l, categoryId: cat };
  });
  return changed ? { ...invoice, lines } : invoice;
}

export function linesTotalCents(invoice: FinanceInvoice): number {
  return invoice.lines.reduce((sum, l) => sum + l.totalCents, 0);
}

/**
 * O que as linhas têm de somar. As linhas guardam os valores do documento sem sinal; o sinal vem do tipo
 * (convenção do servidor: numa nota de crédito o total é negativo e as linhas positivas). Por isso, numa
 * nota de crédito, as linhas comparam-se com o total em valor absoluto (2026-12-06, Nº 165).
 */
export function linesTargetCents(invoice: Pick<FinanceInvoice, "documentType" | "totalCents">): number {
  return invoice.documentType === "credit_note" ? Math.abs(invoice.totalCents) : invoice.totalCents;
}

function categoryCovered(invoice: FinanceInvoice): boolean {
  const readLines = invoice.lines.filter((l) => !l.addedToReconcile);
  if (invoice.categoryId) return true;
  return readLines.length > 0 && readLines.every((l) => l.categoryId !== null);
}

export function reviewIssues(invoice: FinanceInvoice): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const missing = (field: InvoiceField) =>
    issues.push({ field, kind: "missing", message: `${FIELD_LABEL[field]} em falta`, blocking: true });

  if (!invoice.supplier.name.trim()) missing("supplier");
  if (!invoice.number.trim()) missing("number");
  if (!invoice.issueDate) missing("issueDate");
  if (invoice.totalCents === 0) missing("total");
  if (!categoryCovered(invoice)) missing("category");

  if (invoice.supplier.name.trim() && !invoice.supplier.nif) {
    issues.push({ field: "supplier", kind: "identity", message: "Fornecedor sem NIF — fica assinalado como identidade incompleta", blocking: false });
  }

  if (invoice.lines.length > 0) {
    const sum = linesTotalCents(invoice);
    const target = linesTargetCents(invoice);
    if (sum !== target) {
      issues.push({ field: "lines", kind: "mismatch", message: `As linhas somam ${eur(sum)}, o total é ${eur(target)}`, blocking: true });
    }
  }

  for (const l of invoice.lines.filter((x) => x.addedToReconcile)) {
    if (!l.description.trim() || !l.categoryId) {
      issues.push({
        field: "lines",
        kind: "missing",
        message: `Diga o que é a linha acrescentada de ${eur(l.totalCents)} (descrição e categoria) — a categoria decide se o IVA é dedutível`,
        blocking: true,
      });
    }
  }

  if (invoice.duplicateOf) {
    // Por rever: o servidor recusa confirmar (fornecedor + número já existem) — dizê-lo já, com a saída.
    // Numa já confirmada (dados antigos) só avisa: editá-la não pode ficar bloqueado.
    issues.push({ field: "number", kind: "duplicate", message: "Já existe outra fatura deste fornecedor com este número: apague a repetida ou corrija o número", blocking: invoice.reviewStatus === "to_review" });
  } else if (invoice.possibleDuplicateOf) {
    issues.push({ field: "number", kind: "duplicate", message: "Possível duplicada: mesmo fornecedor, data e total com outro número", blocking: false });
  }

  for (const field of invoice.lowConfidenceFields) {
    if (issues.some((i) => i.field === field && i.kind === "missing")) continue;
    issues.push({ field, kind: "low_confidence", message: `Confirme ${FIELD_LABEL[field].toLowerCase()}: a leitura teve dúvidas`, blocking: false });
  }
  return issues;
}

export function canConfirm(invoice: FinanceInvoice): boolean {
  return !reviewIssues(invoice).some((i) => i.blocking);
}

/** O «Detalhe» (linhas) abre sozinho quando há linhas: a lista compacta é leve (2026-12-05). */
export function shouldOpenDetail(invoice: FinanceInvoice): boolean {
  // Com a lista compacta (2026-12-05), as linhas veem-se sempre que existam.
  return invoice.lines.length > 0;
}

/** Um NIF = um fornecedor: ao escrever um NIF de um fornecedor que já existe, propõe-se esse. */
export function supplierWithSameNif(nif: string | null, suppliers: readonly Supplier[], exceptId?: string | null): Supplier | null {
  const n = normalizeNif(nif);
  if (!n) return null;
  return suppliers.find((s) => s.id !== exceptId && normalizeNif(s.nif) === n) ?? null;
}

export function normalizeNif(nif: string | null | undefined): string | null {
  if (!nif) return null;
  const n = nif.replace(/[\s.-]/g, "").toUpperCase();
  return n.length > 0 ? n : null;
}

/**
 * Confirmação automática (Q12c, desligada por omissão): só com dados fiscais garantidos — QR da AT,
 * fornecedor já conhecido, sem suspeita de duplicado, categoria do histórico e nada a bloquear.
 */
export function canAutoConfirm(invoice: FinanceInvoice, autoConfirmEnabled: boolean): boolean {
  return (
    autoConfirmEnabled &&
    invoice.readSource === "qr_at" &&
    invoice.supplier.id !== null &&
    invoice.possibleDuplicateOf === null &&
    !invoice.duplicateOf &&
    invoice.categoryFromHistory &&
    canConfirm(invoice)
  );
}

/** Posição na fila «Por rever» e o seguinte depois de confirmar este. */
export function queuePosition(queueIds: readonly string[], currentId: string): { index: number; total: number; nextId: string | null } {
  const index = queueIds.indexOf(currentId);
  const rest = queueIds.filter((id) => id !== currentId);
  const nextId = index >= 0 ? (queueIds[index + 1] ?? rest[0] ?? null) : (rest[0] ?? null);
  return { index: index >= 0 ? index + 1 : 0, total: queueIds.length, nextId };
}

/**
 * As linhas são só as bases do QR por taxa de IVA («Valor à taxa de IVA 23 % (QR fiscal)»): a fatura foi lida
 * só pelo QR, ou a leitura das linhas falhou. É aí que «Ler linhas» faz sentido (2026-12-05).
 */
export function hasOnlyQrBaseLines(invoice: Pick<FinanceInvoice, "lines">): boolean {
  return invoice.lines.length > 0 && invoice.lines.every((l) => /\(QR fiscal\)\s*$/.test(l.description));
}

/**
 * Fila «Por rever» por ordem de chegada (pedido de 2026-12-05): pelo número de lançamento (atribuído à
 * entrada), a mais antiga primeiro; sem número, pela hora de entrada. A lista e o «seguinte» da revisão
 * usam a mesma ordem. A urgência do vencimento continua assinalada em cada fatura.
 */
export function sortByArrival<T extends Pick<FinanceInvoice, "id" | "entryNumber" | "origin">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.entryNumber != null && b.entryNumber != null && a.entryNumber !== b.entryNumber) return a.entryNumber - b.entryNumber;
    return a.origin.at.localeCompare(b.origin.at) || a.id.localeCompare(b.id);
  });
}
