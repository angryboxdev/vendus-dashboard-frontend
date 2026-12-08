/**
 * Cobertura dos extratos bancários (aviso de mês incompleto — spec do backend
 * `.scratch/aviso-mes-incompleto/spec.md`). Vem em `CashFlowReport.coverage` e `DreReport.coverage`.
 */

export interface CoverageDayRange {
  /** YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
}

export interface AccountStatementCoverage {
  accountId: string;
  bankId: string;
  /** «Banco · Conta». */
  label: string;
  type: "account" | "credit_card";
  isActive: boolean;
  status: "complete" | "partial" | "missing";
  coveredDays: number;
  totalDays: number;
  missingRanges: CoverageDayRange[];
  lastCoveredDate: string | null;
}

/** `none` = completo (✓ discreto); `info` = mês corrente incompleto; `warning` = mês fechado incompleto. */
export type CoverageSeverity = "none" | "info" | "warning";

export interface CoverageSummary {
  complete: boolean;
  severity: CoverageSeverity;
  /** As incompletas primeiro. */
  accounts: AccountStatementCoverage[];
  /** Janela esperada (no mês corrente acaba ontem); `expectedFrom > expectedTo` = janela vazia. */
  expectedFrom: string;
  expectedTo: string;
}
