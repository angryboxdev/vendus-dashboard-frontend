import type { ActivityAmounts, CashFlowFlows, CashFlowReport, CashFlowToClassify } from "../entities/cash-flow.ts";

/** Relatório fictício (março, mês fechado) para os testes. */
export function sampleReport(): CashFlowReport {
  return {
    period: {
      year: 2026,
      month: 3,
      from: "2026-03-01",
      to: "2026-03-31",
      monthEnd: "2026-03-31",
      isCurrentMonth: false,
      previous: { from: "2026-02-01", to: "2026-02-28" },
    },
    days: [
      { date: "2026-03-01", inflowCents: 100_000, outflowCents: 0 },
      { date: "2026-03-02", inflowCents: 50_000, outflowCents: 30_000 },
      { date: "2026-03-03", inflowCents: 0, outflowCents: 10_000 },
    ],
    previousDays: [
      { date: "2026-02-01", inflowCents: 80_000, outflowCents: 20_000 },
      { date: "2026-02-02", inflowCents: 0, outflowCents: 30_000 },
    ],
    totals: { inflowCents: 150_000, outflowCents: 40_000, netCents: 110_000, marginPct: 73.3 },
    previousTotals: { inflowCents: 80_000, outflowCents: 50_000, netCents: 30_000, marginPct: 37.5 },
    inflowKinds: [
      { movementKind: "sales", amountCents: 120_000, previousAmountCents: 80_000 },
      { movementKind: "transfer_in", amountCents: 30_000, previousAmountCents: 0 },
    ],
    categories: [
      {
        key: "g-pes",
        type: "group",
        groupId: "g-pes",
        code: "PES",
        name: "Pessoal",
        movementKind: null,
        amountCents: 25_000,
        previousAmountCents: 20_000,
        children: [
          { key: "c-sal", categoryId: "c-sal", code: "PES.01", name: "Salários", amountCents: 20_000, previousAmountCents: 20_000 },
          { key: "c-enc", categoryId: "c-enc", code: "PES.02", name: "Encargos", amountCents: 5_000, previousAmountCents: 0 },
        ],
      },
      { key: "kind:transfer_out", type: "unclassified", groupId: null, code: null, name: null, movementKind: "transfer_out", amountCents: 8_000, previousAmountCents: 0, children: [] },
      { key: "g-opd", type: "group", groupId: "g-opd", code: "OPD", name: "Operação Direta", movementKind: null, amountCents: 5_000, previousAmountCents: 25_000, children: [] },
      { key: "g-est", type: "group", groupId: "g-est", code: "EST", name: "Estrutura & Instalações", movementKind: null, amountCents: 2_000, previousAmountCents: 5_000, children: [] },
    ],
    justification: { totalCents: 40_000, justifiedCents: 32_400, percent: 81, pendingCount: 2 },
  };
}

const amounts = (a: Partial<ActivityAmounts> = {}): ActivityAmounts => ({ operating: 0, investing: 0, financing: 0, unclassified: 0, ...a });

/**
 * Fluxo V2 fictício (março): vendas 1500 €, despesas 400 €; um forno (investimento) de 300 €, um
 * suprimento de sócio de 500 € e uma transferência por classificar de 200 € (entrada) e 200 € (saída).
 */
export function sampleFlows(): CashFlowFlows {
  const line = (key: string, direction: "in" | "out", activity: CashFlowFlows["lines"][number]["activity"], label: string | null, amountCents: number, kind: string | null = null, count = 1) => ({
    key, direction, activity, label, kind, groupId: null, code: null, amountCents, previousAmountCents: 0, count,
  });
  return {
    lines: [
      line("in:operating:r:card", "in", "operating", "Terminal de pagamento (TPA)", 120_000, null, 20),
      line("in:operating:p:uber_eats", "in", "operating", "Uber Eats", 30_000, null, 4),
      line("out:operating:g:pes", "out", "operating", "Pessoal", 25_000),
      line("out:operating:k:card_purchase", "out", "operating", null, 15_000, "card_purchase", 3),
      line("out:investing:c:equip", "out", "investing", "Equipamentos", 30_000),
      line("in:financing:c:socios", "in", "financing", "Retirada / Participação de Sócios", 50_000),
      line("in:unclassified:k:transfer_in", "in", "unclassified", null, 20_000, "transfer_in"),
      line("out:unclassified:k:transfer_out", "out", "unclassified", null, 20_000, "transfer_out"),
    ],
    days: [
      { date: "2026-03-01", inflow: amounts({ operating: 100_000 }), outflow: amounts({ operating: 10_000 }) },
      { date: "2026-03-02", inflow: amounts({ operating: 50_000, financing: 50_000, unclassified: 20_000 }), outflow: amounts({ operating: 30_000, unclassified: 20_000 }) },
      { date: "2026-03-03", inflow: amounts(), outflow: amounts({ investing: 30_000 }) },
    ],
    passThrough: { candidateCount: 1, confirmedCents: 7_000 },
    balances: [
      { accountId: "a1", bankName: "Banco A", accountName: "Ordem", openingCents: 500_000, closingCents: 600_000 },
      { accountId: "a2", bankName: "Banco B", accountName: null, openingCents: null, closingCents: null },
    ],
  };
}

/** Por classificar fictício: a entrada e a saída de 200 € são uma passagem provável. */
export function sampleToClassify(): CashFlowToClassify {
  return {
    unclassified: [
      { id: "in-1", direction: "in", date: "2026-03-02", amountCents: 20_000, label: "TRF. P/O EMPRESA EXEMPLO" },
      { id: "out-1", direction: "out", date: "2026-03-04", amountCents: 20_000, label: "TRF P/ OUTRA EXEMPLO" },
    ],
    passThroughCandidates: [
      { creditId: "in-1", debitId: "out-1", amountCents: 20_000, creditDate: "2026-03-02", debitDate: "2026-03-04", creditLabel: "TRF. P/O EMPRESA EXEMPLO", debitLabel: "TRF P/ OUTRA EXEMPLO" },
    ],
  };
}
