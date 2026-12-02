import type { FinanceInvoice, InvoiceLine } from "../entities/invoice.ts";

/**
 * «As linhas não batem com o total» — diagnóstico e correções propostas (decisão de 2026-12-02:
 * ajudar a corrigir, mantendo o bloqueio). O QR da AT não traz linhas; traz o total e o valor por
 * taxa de IVA, que são fidedignos. As linhas vêm do modelo do fornecedor ou da IA e é aí que falham.
 * Por isso, numa fatura lida por QR, nunca se propõe mudar o total.
 *
 * Valores das linhas: com IVA (`totalCents`).
 */

export type MismatchCause = "rounding" | "net_lines" | "missing_by_rate" | "missing" | "excess";

export type MismatchFix =
  | { kind: "add_line"; amountCents: number; vatRate: number; label: string }
  | { kind: "gross_up_lines"; label: string }
  | { kind: "adjust_last_line"; amountCents: number; label: string }
  | { kind: "use_lines_total"; label: string };

export interface MismatchDiagnosis {
  differenceCents: number;
  cause: MismatchCause;
  /** Frase para o utilizador: o que está errado e porquê, provavelmente. */
  message: string;
  fixes: MismatchFix[];
}

const ROUNDING_TOLERANCE = 5; // cêntimos
const eur = (c: number) => (c / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });
const sum = (lines: readonly InvoiceLine[]) => lines.reduce((s, l) => s + l.totalCents, 0);
const gross = (net: number, rate: number) => Math.round(net * (1 + rate / 100));

function mostCommonRate(lines: readonly InvoiceLine[]): number {
  const count = new Map<number, number>();
  for (const l of lines) count.set(l.vatRate, (count.get(l.vatRate) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 23;
}

export function diagnoseLinesMismatch(invoice: FinanceInvoice): MismatchDiagnosis | null {
  const lines = invoice.lines;
  if (lines.length === 0) return null;
  const linesTotal = sum(lines);
  const diff = invoice.totalCents - linesTotal;
  if (diff === 0) return null;
  const fromQr = invoice.readSource === "qr_at";
  const canChangeTotal: MismatchFix[] = fromQr ? [] : [{ kind: "use_lines_total", label: `Usar ${eur(linesTotal)} como total` }];

  // 1. Arredondamento: poucos cêntimos.
  if (Math.abs(diff) <= ROUNDING_TOLERANCE) {
    return {
      differenceCents: diff,
      cause: "rounding",
      message: `Diferença de ${eur(Math.abs(diff))} — é arredondamento.`,
      fixes: [{ kind: "adjust_last_line", amountCents: diff, label: `Acertar ${eur(Math.abs(diff))} na última linha` }],
    };
  }

  // 2. Linhas lidas sem IVA: com o IVA de cada linha, batem com o total.
  const grossed = lines.reduce((s, l) => s + gross(l.totalCents, l.vatRate), 0);
  if (Math.abs(invoice.totalCents - grossed) <= ROUNDING_TOLERANCE * lines.length && grossed !== linesTotal) {
    return {
      differenceCents: diff,
      cause: "net_lines",
      message: "As linhas parecem ter sido lidas sem IVA: com o IVA de cada linha, somam o total da fatura.",
      fixes: [{ kind: "gross_up_lines", label: "Converter linhas para valores com IVA" }],
    };
  }

  // 3. Lida por QR: comparar por taxa diz onde está a diferença.
  if (invoice.qrVat && invoice.qrVat.length > 0) {
    const byRate = invoice.qrVat
      .map((q) => {
        const qrGross = q.baseCents + q.vatCents;
        const linesAtRate = sum(lines.filter((l) => l.vatRate === q.rate));
        return { rate: q.rate, missing: qrGross - linesAtRate };
      })
      .filter((r) => r.missing !== 0);
    if (byRate.length > 0 && byRate.every((r) => r.missing > 0)) {
      const parts = byRate.map((r) => `${eur(r.missing)} na taxa de ${r.rate}%`);
      return {
        differenceCents: diff,
        cause: "missing_by_rate",
        message: `Segundo o QR da AT, faltam ${parts.join(" e ")} — provavelmente ${byRate.length === 1 ? "uma linha que não foi lida" : "linhas que não foram lidas"}. As outras taxas estão certas.`,
        fixes: byRate.map((r) => ({ kind: "add_line" as const, amountCents: r.missing, vatRate: r.rate, label: `Acrescentar linha de ${eur(r.missing)} a ${r.rate}%` })),
      };
    }
  }

  // 4. Genérico.
  const rate = mostCommonRate(lines);
  if (diff > 0) {
    return {
      differenceCents: diff,
      cause: "missing",
      message: `Faltam ${eur(diff)} nas linhas — pode ser uma linha não lida ou portes, taxas ou vasilhame no rodapé.`,
      fixes: [{ kind: "add_line", amountCents: diff, vatRate: rate, label: `Acrescentar linha de ${eur(diff)} a ${rate}%` }, ...canChangeTotal],
    };
  }
  return {
    differenceCents: diff,
    cause: "excess",
    message: `As linhas passam o total em ${eur(-diff)} — pode ser uma linha repetida ou um desconto que não foi lido.`,
    fixes: [{ kind: "add_line", amountCents: diff, vatRate: rate, label: `Acrescentar desconto de ${eur(-diff)} a ${rate}%` }, ...canChangeTotal],
  };
}

/** Aplica uma correção (função pura): devolve a fatura com as linhas/total acertados. */
export function applyMismatchFix(invoice: FinanceInvoice, fix: MismatchFix, newLineId: string): FinanceInvoice {
  switch (fix.kind) {
    case "add_line": {
      const line: InvoiceLine = {
        id: newLineId,
        description: fix.amountCents < 0 ? "Desconto (não lido)" : "Linha por identificar",
        quantity: 1,
        unitCents: fix.amountCents,
        vatRate: fix.vatRate,
        totalCents: fix.amountCents,
        categoryId: invoice.categoryId ?? invoice.lines[0]?.categoryId ?? null,
      };
      return { ...invoice, lines: [...invoice.lines, line] };
    }
    case "gross_up_lines":
      return { ...invoice, lines: invoice.lines.map((l) => ({ ...l, totalCents: gross(l.totalCents, l.vatRate), unitCents: gross(l.unitCents, l.vatRate) })) };
    case "adjust_last_line": {
      const last = invoice.lines.at(-1)!;
      return { ...invoice, lines: invoice.lines.map((l) => (l.id === last.id ? { ...l, totalCents: l.totalCents + fix.amountCents, unitCents: l.unitCents + fix.amountCents } : l)) };
    }
    case "use_lines_total":
      return invoice.readSource === "qr_at" ? invoice : { ...invoice, totalCents: sum(invoice.lines) };
  }
}
