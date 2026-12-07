import type { AccountOption, Installment, LoanDetail, LoanIdentityInput, LoanListItem, LoanPreview, LoanTermsInput, OpeningCharges } from "../../domain/entities/loan.ts";
import type { LoansApiPort } from "../../domain/ports/out/loans-api.port.ts";

/** Plano FICTÍCIO (para testes/offline): carência e capital igual, como no backend, sem as subtilezas de datas. */
function fakeSchedule(t: LoanTermsInput, paidMonths: number): Installment[] {
  const out: Installment[] = [];
  const total = t.graceMonths + t.amortizationMonths;
  const capitalEach = Math.round(t.principalCents / t.amortizationMonths);
  let debt = t.principalCents;
  const [y, m] = t.firstDueDate.split("-").map(Number) as [number, number];
  for (let n = 1; n <= total; n++) {
    const d = new Date(Date.UTC(y, m - 1 + n - 1, t.dueDay));
    const dueDate = d.toISOString().slice(0, 10);
    const interestCents = Math.round((debt * t.tanPct) / 100 / 12);
    const feesCents = Math.round(Math.max((t.principalCents * t.monitoringFeePct) / 100, t.monitoringFeeMinCents) / 12) + t.processingFeeCents;
    const interestStampCents = Math.round((interestCents * t.stampFeesPct) / 100);
    const feesStampCents = Math.round((feesCents * t.stampFeesPct) / 100);
    const capitalCents = n <= t.graceMonths ? 0 : n === total ? debt : capitalEach;
    const debtBeforeCents = debt;
    debt -= capitalCents;
    const totalCents = capitalCents + interestCents + feesCents + interestStampCents + feesStampCents;
    const paid = n <= paidMonths;
    out.push({
      n, dueDate, phase: n <= t.graceMonths ? "grace" : "amortization", capitalCents, interestCents, feesCents, interestStampCents, feesStampCents, totalCents,
      debtBeforeCents, debtAfterCents: debt, tanPct: t.tanPct, state: paid ? "matched" : "forecast",
      debit: paid ? { id: `d${n}`, date: dueDate, amountCents: totalCents } : null,
      split: paid ? { capitalCents, interestCents, feesCents, stampCents: interestStampCents + feesStampCents, divergent: false, diffCents: 0 } : null,
    });
  }
  return out;
}

const opening = (t: LoanTermsInput): OpeningCharges => {
  const openingFeeCents = Math.max(Math.round((t.principalCents * t.openingFeePct) / 100), t.openingFeeMinCents);
  const openingFeeStampCents = Math.round((openingFeeCents * t.stampFeesPct) / 100);
  const creditStampCents = Math.round((t.principalCents * t.stampCreditPct) / 100);
  const totalCents = openingFeeCents + openingFeeStampCents + creditStampCents;
  return { openingFeeCents, openingFeeStampCents, creditStampCents, totalCents, netDisbursedCents: t.principalCents - totalCents };
};

export const FAKE_TERMS: LoanTermsInput = {
  principalCents: 6_500_000, rateKind: "variable", fixedSpreadPct: 1.25, indexName: "Euribor 12m", indexPct: 2.804, tanPct: 4.054,
  graceMonths: 6, amortizationMonths: 54, modality: "equal_capital", contractDate: "2026-06-22", firstDueDate: "2026-07-22", dueDay: 22,
  openingFeePct: 0.5, openingFeeMinCents: 20_000, monitoringFeePct: 1, monitoringFeeMinCents: 21_000, processingFeeCents: 415, stampCreditPct: 0.6, stampFeesPct: 4,
};

function detail(id: string, identity: LoanIdentityInput, terms: LoanTermsInput, paidMonths: number): LoanDetail {
  const installments = fakeSchedule(terms, paidMonths);
  const o = opening(terms);
  const paid = installments.filter((i) => i.split);
  const paidCapitalCents = paid.reduce((s, i) => s + i.capitalCents, 0);
  return {
    id, ...identity, terms, rateChanges: [], recurrenceId: "rec-1", ruleId: "rule-1", disbursementMovementId: "credit-1", opening: o, installments,
    summary: {
      debtCents: terms.principalCents - paidCapitalCents,
      next: installments.find((i) => !i.debit) ?? null,
      firstCapital: installments.find((i) => i.capitalCents > 0) ?? null,
      yearCostsCents: paid.reduce((s, i) => s + i.totalCents - i.capitalCents, 0) + o.totalCents,
      yearOpeningChargesCents: o.totalCents,
      paidCapitalCents,
      paidPct: paidCapitalCents / terms.principalCents,
      endDate: installments[installments.length - 1]!.dueDate,
      totalCostCents: installments.reduce((s, i) => s + i.totalCents - i.capitalCents, 0) + o.totalCents,
    },
  };
}

/** Empréstimos em memória — dados fictícios, nada é gravado fora do browser. */
export class InMemoryLoansApiAdapter implements LoansApiPort {
  private readonly loans = new Map<string, LoanDetail>();
  readonly created: unknown[] = [];

  constructor(opts: { seed?: boolean; recurrenceId?: string } = {}) {
    if (opts.seed ?? true) {
      const d = detail("loan-1", { name: "Empréstimo de tesouraria", bankName: "Banco Exemplo", product: "Linha exemplo", reference: "OP-1", bankAccountId: "acc-1", debitDescription: "COBRANCA PRESTACAO" }, FAKE_TERMS, 5);
      this.loans.set("loan-1", { ...d, recurrenceId: opts.recurrenceId ?? "rec-1" });
    }
  }

  async list(): Promise<LoanListItem[]> {
    return [...this.loans.values()].map((l) => ({
      id: l.id, recurrenceId: l.recurrenceId, name: l.name, bankName: l.bankName, product: l.product, reference: l.reference, bankAccountId: l.bankAccountId, debitDescription: l.debitDescription,
      principalCents: l.terms.principalCents, debtCents: l.summary.debtCents, next: l.summary.next ? { dueDate: l.summary.next.dueDate, amountCents: l.summary.next.totalCents } : null,
      endDate: l.summary.endDate, paidPct: l.summary.paidPct, divergentCount: 0,
    }));
  }

  async get(id: string): Promise<LoanDetail> {
    const l = this.loans.get(id);
    if (!l) throw new Error("Empréstimo não encontrado.");
    return l;
  }

  async preview(input: { bankAccountId: string; debitDescription: string; terms: LoanTermsInput }): Promise<LoanPreview> {
    const d = detail("preview", { name: "", bankName: "", product: null, reference: null, ...input }, input.terms, 5);
    return { opening: d.opening, installments: d.installments, check: { matched: 5, diff: 0, missing: 0 }, disbursement: { id: "credit-1", date: input.terms.contractDate, amountCents: d.opening.netDisbursedCents }, summary: d.summary };
  }

  async create(input: LoanIdentityInput & { terms: LoanTermsInput }): Promise<{ id: string }> {
    this.created.push(input);
    const id = `loan-${this.loans.size + 1}`;
    this.loans.set(id, { ...detail(id, input, input.terms, 0), recurrenceId: `rec-${id}` });
    return { id };
  }

  async listAccounts(): Promise<AccountOption[]> {
    return [{ id: "acc-1", label: "Banco Exemplo · Conta principal" }, { id: "acc-2", label: "Outro Banco · Conta à ordem" }];
  }
}
