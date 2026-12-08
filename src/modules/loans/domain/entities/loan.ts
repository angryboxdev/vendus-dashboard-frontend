/** Contrato com o backend (`/api/loans`, módulo loans). Valores em cêntimos; datas AAAA-MM-DD; % ao ano. */

export type RateKind = "fixed" | "variable";
export type RepaymentModality = "equal_capital" | "annuity";

export interface LoanTermsInput {
  principalCents: number;
  rateKind: RateKind;
  fixedSpreadPct: number | null;
  indexName: string | null;
  indexPct: number | null;
  tanPct: number;
  graceMonths: number;
  amortizationMonths: number;
  modality: RepaymentModality;
  contractDate: string;
  firstDueDate: string;
  dueDay: number;
  openingFeePct: number;
  openingFeeMinCents: number;
  monitoringFeePct: number;
  monitoringFeeMinCents: number;
  processingFeeCents: number;
  stampCreditPct: number;
  stampFeesPct: number;
}

export interface LoanIdentityInput {
  name: string;
  bankName: string;
  product: string | null;
  reference: string | null;
  bankAccountId: string;
  /** Texto do débito da prestação no extrato (ex.: «COBRANCA PRESTACAO»). */
  debitDescription: string;
}

export type InstallmentState = "matched" | "diff" | "late" | "forecast";

export interface Installment {
  n: number;
  dueDate: string;
  phase: "grace" | "amortization";
  capitalCents: number;
  interestCents: number;
  feesCents: number;
  interestStampCents: number;
  feesStampCents: number;
  totalCents: number;
  debtBeforeCents: number;
  debtAfterCents: number;
  tanPct: number;
  state: InstallmentState;
  debit: { id: string; date: string; amountCents: number } | null;
  split: { capitalCents: number; interestCents: number; feesCents: number; stampCents: number; divergent: boolean; diffCents: number } | null;
}

export interface OpeningCharges {
  openingFeeCents: number;
  openingFeeStampCents: number;
  creditStampCents: number;
  totalCents: number;
  netDisbursedCents: number;
}

export interface LoanSummary {
  debtCents: number;
  next: Installment | null;
  firstCapital: Installment | null;
  yearCostsCents: number;
  yearOpeningChargesCents: number;
  paidCapitalCents: number;
  paidPct: number;
  endDate: string;
  totalCostCents: number;
}

export interface LoanListItem extends LoanIdentityInput {
  id: string;
  /** Recorrência «Prestação» do empréstimo: as Recorrências abrem o empréstimo a partir dela. */
  recurrenceId: string | null;
  principalCents: number;
  debtCents: number;
  next: { dueDate: string; amountCents: number } | null;
  endDate: string;
  paidPct: number;
  /** Meses com diferença ou em atraso face ao extrato. */
  divergentCount: number;
}

export interface LoanDetail extends LoanIdentityInput {
  id: string;
  terms: LoanTermsInput;
  rateChanges: { effectiveFrom: string; tanPct: number }[];
  recurrenceId: string | null;
  ruleId: string | null;
  disbursementMovementId: string | null;
  opening: OpeningCharges;
  installments: Installment[];
  summary: LoanSummary;
}

export interface LoanPreview {
  opening: OpeningCharges;
  installments: Installment[];
  check: { matched: number; diff: number; missing: number };
  disbursement: { id: string; date: string; amountCents: number } | null;
  summary: LoanSummary;
}

/** Conta à ordem onde a prestação é debitada. */
export interface AccountOption {
  id: string;
  label: string;
}

export const stampCents = (i: Pick<Installment, "interestStampCents" | "feesStampCents">): number => i.interestStampCents + i.feesStampCents;
