import type { AccountStatementCoverage, CoverageSummary } from "../entities/statement-coverage.ts";

/** Uma conta com extrato em falta, pronta a mostrar. */
export interface MissingAccountLine {
  accountId: string;
  label: string;
  /** Ex.: «16/11–30/11», «todo o mês», «01/12–03/12 e 10/12». */
  missing: string;
  /** Conta → mês nos Bancos, onde se importa o extrato. */
  importPath: string;
}

export type CoverageNotice =
  | { kind: "complete" }
  | { kind: "incomplete"; tone: "info" | "warning"; title: string; accounts: MissingAccountLine[] };

const MAX_RANGES = 3;

/** «2026-11-16» → «16/11». */
export const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function missingText(a: AccountStatementCoverage, summary: CoverageSummary, isCurrentMonth: boolean): string {
  const whole = a.missingRanges.length === 1 && a.missingRanges[0]!.from === summary.expectedFrom && a.missingRanges[0]!.to === summary.expectedTo;
  if (whole) return isCurrentMonth ? `sem extrato este mês (até ${dayMonth(summary.expectedTo)})` : "todo o mês";
  const parts = a.missingRanges.map((r) => (r.from === r.to ? dayMonth(r.from) : `${dayMonth(r.from)}–${dayMonth(r.to)}`));
  const shown = parts.slice(0, MAX_RANGES);
  const extra = parts.length - shown.length;
  const text = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} e ${shown[shown.length - 1]}` : shown[0] ?? "";
  return extra > 0 ? `${text} (+${extra} intervalos)` : text;
}

/**
 * O que mostrar sobre os extratos de um mês: nada (sem dados do servidor), um ✓ discreto (completo) ou o
 * aviso com as contas em falta — informativo no mês corrente, âmbar num mês fechado.
 */
export function coverageNotice(summary: CoverageSummary | null | undefined, period: { year: number; month: number }): CoverageNotice | null {
  if (!summary) return null;
  if (summary.complete) return { kind: "complete" };
  const isCurrentMonth = summary.severity === "info";
  const accounts = summary.accounts
    .filter((a) => a.status !== "complete")
    .map((a) => ({
      accountId: a.accountId,
      label: a.label,
      missing: missingText(a, summary, isCurrentMonth),
      importPath: `/financial/bank-statements/banks/${a.bankId}/accounts/${a.accountId}/${period.year}/${period.month}`,
    }));
  return {
    kind: "incomplete",
    tone: isCurrentMonth ? "info" : "warning",
    title: isCurrentMonth ? `Extratos em falta até ${dayMonth(summary.expectedTo)}` : "Mês incompleto",
    accounts,
  };
}
