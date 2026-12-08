import type { CoverageSummary } from "./statement-coverage.ts";

/**
 * Fluxo de caixa do mês, só a partir do banco — contrato de `GET /api/reports/dre/fluxo-caixa`
 * (módulo backend `cash-flow`). Valores em cêntimos.
 */

export interface CashFlowPeriod {
  year: number;
  month: number;
  /** YYYY-MM-DD, primeiro dia do mês. */
  from: string;
  /** Último dia com dados: hoje no mês corrente, senão o fim do mês. */
  to: string;
  monthEnd: string;
  isCurrentMonth: boolean;
  /** Mesmos dias do mês anterior (ou o mês anterior inteiro, num mês fechado). */
  previous: { from: string; to: string };
}

export interface CashFlowDay {
  date: string;
  inflowCents: number;
  outflowCents: number;
}

export interface CashFlowTotals {
  inflowCents: number;
  outflowCents: number;
  netCents: number;
  /** Resultado ÷ entradas, em %; null sem entradas. */
  marginPct: number | null;
}

export interface CashFlowInflowKind {
  movementKind: string;
  amountCents: number;
  previousAmountCents: number;
}

export interface CashFlowCategoryChild {
  key: string;
  categoryId: string | null;
  code: string | null;
  name: string | null;
  amountCents: number;
  previousAmountCents: number;
}

export interface CashFlowCategory {
  key: string;
  /** «group»: centro de custo; «unclassified»: saída sem categoria, pelo tipo genérico do banco. */
  type: "group" | "unclassified";
  groupId: string | null;
  code: string | null;
  name: string | null;
  movementKind: string | null;
  amountCents: number;
  previousAmountCents: number;
  children: CashFlowCategoryChild[];
}

export interface CashFlowJustification {
  totalCents: number;
  justifiedCents: number;
  /** 0–100; null sem saídas. */
  percent: number | null;
  pendingCount: number;
}

export interface CashFlowReport {
  period: CashFlowPeriod;
  days: CashFlowDay[];
  previousDays: CashFlowDay[];
  totals: CashFlowTotals;
  previousTotals: CashFlowTotals;
  inflowKinds: CashFlowInflowKind[];
  categories: CashFlowCategory[];
  justification: CashFlowJustification;
  /** Extratos do mês e do período de comparação (aviso de mês incompleto); ausente/null em servidores antigos. */
  coverage?: { current: CoverageSummary; previous: CoverageSummary } | null;
  /** Fluxo por atividade (V2: operacional | real); ausente em servidores antigos. */
  flows?: CashFlowFlows;
}

/** Atividades que contam no fluxo (passagens e transferências entre contas próprias nunca contam). */
export type CashActivity = "operating" | "investing" | "financing" | "unclassified";

export interface CashFlowLine {
  key: string;
  direction: "in" | "out";
  activity: CashActivity;
  /** Nome da categoria/plataforma; null → nome pelo `kind` (tipo genérico do banco). */
  label: string | null;
  kind: string | null;
  groupId: string | null;
  code: string | null;
  amountCents: number;
  previousAmountCents: number;
  count: number;
}

export type ActivityAmounts = Record<CashActivity, number>;

export interface CashFlowActivityDay {
  date: string;
  inflow: ActivityAmounts;
  outflow: ActivityAmounts;
}

export interface AccountBalance {
  accountId: string;
  bankName: string | null;
  accountName: string | null;
  /** Saldo antes do 1.º dia do período; null sem movimentos antes. */
  openingCents: number | null;
  /** Saldo no último movimento até ao fim do período; null sem saldo no extrato. */
  closingCents: number | null;
}

export interface CashFlowFlows {
  lines: CashFlowLine[];
  days: CashFlowActivityDay[];
  /** Passagens prováveis (quantas) e confirmadas (valor, não conta). */
  passThrough: { candidateCount: number; confirmedCents: number };
  balances: AccountBalance[];
}

/** Maiores movimentos por classificar (com o descritivo do extrato) — `GET …/fluxo-caixa/por-classificar`. */
export interface UnclassifiedMovement {
  id: string;
  direction: "in" | "out";
  date: string;
  amountCents: number;
  label: string;
}

/** Entrada e saída por classificar com o mesmo valor e poucos dias de diferença. */
export interface PassThroughCandidate {
  creditId: string;
  debitId: string;
  amountCents: number;
  creditDate: string;
  debitDate: string;
  creditLabel: string;
  debitLabel: string;
}

export interface CashFlowToClassify {
  unclassified: UnclassifiedMovement[];
  passThroughCandidates: PassThroughCandidate[];
}

/** Painel «Para tratar» — estado atual, não depende do mês (`GET /api/reports/dre/fluxo-caixa/para-tratar`). */
export interface CashFlowToHandle {
  /** Contas a pagar em aberto (pendentes + em atraso) e só as em atraso, em cêntimos. */
  payables: { dueCents: number; overdueCents: number };
  /** Faturas importadas ainda por rever/confirmar. */
  invoicesToReview: number;
}
