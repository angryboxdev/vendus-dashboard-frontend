import type { AccountBalance, CashActivity, CashFlowFlows, CashFlowLine } from "../entities/cash-flow.ts";

/**
 * Fluxo de caixa V2 (2026-12-08): o mesmo relatório visto em dois modos.
 * - **Operacional** — só o dinheiro gerado pelo restaurante (atividade «operação»).
 * - **Real** — tudo o que entrou e saiu dos bancos: operação, investimento, financiamento e o que está
 *   por classificar. Passagens e transferências entre contas próprias nunca contam (o servidor já as tira).
 */
export type CashFlowMode = "operational" | "real";

export const ACTIVITIES: CashActivity[] = ["operating", "investing", "financing", "unclassified"];

export const ACTIVITY_LABELS: Record<CashActivity, string> = {
  operating: "Operação",
  investing: "Investimento",
  financing: "Financiamento",
  unclassified: "Por classificar",
};

export const activitiesIn = (mode: CashFlowMode): CashActivity[] => (mode === "real" ? ACTIVITIES : ["operating"]);

export interface FlowRow {
  key: string;
  label: string;
  activity: CashActivity;
  amountCents: number;
  previousAmountCents: number;
  count: number;
}

export interface FlowDay {
  /** Dia do mês (1–31). */
  day: number;
  date: string;
  inflowCents: number;
  outflowCents: number;
  /** Resultado acumulado desde o dia 1 do período. */
  accumulatedCents: number;
}

export interface FlowsView {
  inflowCents: number;
  outflowCents: number;
  netCents: number;
  /** Resultado ÷ entradas, em %; null sem entradas. */
  marginPct: number | null;
  ins: FlowRow[];
  outs: FlowRow[];
  days: FlowDay[];
  /** Resultado de cada atividade (entradas − saídas), sempre as quatro. */
  bridge: Array<{ activity: CashActivity; netCents: number }>;
  operatingNetCents: number;
  realNetCents: number;
  /** O que o modo Operacional deixa de fora (para o explicar). */
  leftOut: { inflowCents: number; outflowCents: number; unclassifiedCount: number };
}

const sum = (lines: CashFlowLine[]) => lines.reduce((a, l) => a + l.amountCents, 0);

/** Linhas de uma direção, do maior para o menor; o nome vem da categoria/plataforma ou do tipo do banco. */
function rowsOf(lines: CashFlowLine[], labelOf: (kind: string | null) => string): FlowRow[] {
  return lines
    .filter((l) => l.amountCents !== 0)
    .map((l) => ({ key: l.key, label: l.label ?? labelOf(l.kind), activity: l.activity, amountCents: l.amountCents, previousAmountCents: l.previousAmountCents, count: l.count }))
    .sort((a, b) => b.amountCents - a.amountCents);
}

export function flowsView(flows: CashFlowFlows, mode: CashFlowMode, labelOf: (kind: string | null) => string): FlowsView {
  const counted = new Set(activitiesIn(mode));
  const lines = flows.lines.filter((l) => counted.has(l.activity));
  const inLines = lines.filter((l) => l.direction === "in");
  const outLines = lines.filter((l) => l.direction === "out");
  const inflowCents = sum(inLines);
  const outflowCents = sum(outLines);
  const netOf = (a: CashActivity) =>
    sum(flows.lines.filter((l) => l.activity === a && l.direction === "in")) - sum(flows.lines.filter((l) => l.activity === a && l.direction === "out"));
  const bridge = ACTIVITIES.map((activity) => ({ activity, netCents: netOf(activity) }));
  const others = flows.lines.filter((l) => l.activity !== "operating");

  let acc = 0;
  const days = flows.days.map((d) => {
    const inflow = [...counted].reduce((a, k) => a + d.inflow[k], 0);
    const outflow = [...counted].reduce((a, k) => a + d.outflow[k], 0);
    acc += inflow - outflow;
    return { day: Number(d.date.slice(8, 10)), date: d.date, inflowCents: inflow, outflowCents: outflow, accumulatedCents: acc };
  });

  return {
    inflowCents,
    outflowCents,
    netCents: inflowCents - outflowCents,
    marginPct: inflowCents > 0 ? Math.round(((inflowCents - outflowCents) / inflowCents) * 100) : null,
    ins: rowsOf(inLines, labelOf),
    outs: rowsOf(outLines, labelOf),
    days,
    bridge,
    operatingNetCents: netOf("operating"),
    realNetCents: bridge.reduce((a, b) => a + b.netCents, 0),
    leftOut: {
      inflowCents: sum(others.filter((l) => l.direction === "in")),
      outflowCents: sum(others.filter((l) => l.direction === "out")),
      unclassifiedCount: others.filter((l) => l.activity === "unclassified").reduce((a, l) => a + l.count, 0),
    },
  };
}

export interface BalancesView {
  /** Soma dos saldos no fim; null se nenhuma conta tem saldo. */
  closingCents: number | null;
  /** Variação no período, só com as contas que têm saldo no início e no fim. */
  changeCents: number | null;
  accounts: Array<AccountBalance & { name: string }>;
  /** Contas sem saldo no extrato (ex.: importações sem a coluna do saldo). */
  missing: number;
}

export function balancesView(balances: AccountBalance[]): BalancesView {
  const withClosing = balances.filter((b) => b.closingCents !== null);
  const both = balances.filter((b) => b.closingCents !== null && b.openingCents !== null);
  return {
    closingCents: withClosing.length ? withClosing.reduce((a, b) => a + (b.closingCents ?? 0), 0) : null,
    changeCents: both.length ? both.reduce((a, b) => a + (b.closingCents ?? 0) - (b.openingCents ?? 0), 0) : null,
    accounts: balances
      .map((b) => ({ ...b, name: [b.bankName, b.accountName].filter(Boolean).join(" · ") || "Conta" }))
      .sort((a, b) => (b.closingCents ?? -Infinity) - (a.closingCents ?? -Infinity)),
    missing: balances.length - withClosing.length,
  };
}

/** Diferença em dias entre duas datas ISO (sem sinal). */
export const daysBetween = (a: string, b: string) =>
  Math.round(Math.abs(Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${b.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
