import type { LoanIdentityInput, LoanTermsInput, RepaymentModality } from "../entities/loan.ts";

/** O formulário «Novo empréstimo», como o utilizador o escreve (números em formato PT: «65 000,00», «4,054»). */
export interface LoanForm {
  name: string;
  bankName: string;
  product: string;
  reference: string;
  bankAccountId: string;
  debitDescription: string;
  principal: string;
  modality: RepaymentModality;
  variableRate: boolean;
  indexName: string;
  indexPct: string;
  spreadPct: string;
  tanPct: string;
  graceMonths: string;
  amortizationMonths: string;
  contractDate: string;
  firstDueDate: string;
  dueDay: string;
  openingFeePct: string;
  openingFeeMin: string;
  monitoringFeePct: string;
  monitoringFeeMin: string;
  processingFee: string;
  stampCreditPct: string;
  stampFeesPct: string;
}

/** Imposto do selo habitual em Portugal (crédito > 5 anos: 0,6 %; juros e comissões: 4 %) — o utilizador confirma. */
export const emptyLoanForm = (): LoanForm => ({
  name: "",
  bankName: "",
  product: "",
  reference: "",
  bankAccountId: "",
  debitDescription: "",
  principal: "",
  modality: "equal_capital",
  variableRate: true,
  indexName: "Euribor 12m",
  indexPct: "",
  spreadPct: "",
  tanPct: "",
  graceMonths: "0",
  amortizationMonths: "",
  contractDate: "",
  firstDueDate: "",
  dueDay: "",
  openingFeePct: "0",
  openingFeeMin: "0",
  monitoringFeePct: "0",
  monitoringFeeMin: "0",
  processingFee: "0",
  stampCreditPct: "0,6",
  stampFeesPct: "4",
});

/** «65 000,00» / «65.000,00» / «65000.5» → número; vazio ou inválido → null. */
export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/\s|€|%/g, "");
  if (!s) return null;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  return Number(normalized);
}

export const toCents = (raw: string): number | null => {
  const n = parseNumber(raw);
  return n === null ? null : Math.round(n * 100);
};

/** Dia `day` do mês seguinte à contratação (a 1.ª prestação, sem carência). */
export function suggestFirstDueDate(contractDate: string, day: number): string {
  const [y, m] = contractDate.split("-").map(Number) as [number, number];
  const next = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export type LoanFormResult =
  | { ok: true; identity: LoanIdentityInput; terms: LoanTermsInput }
  | { ok: false; errors: Partial<Record<keyof LoanForm, string>> };

/** Valida o formulário e converte-o no pedido à API. */
export function readLoanForm(form: LoanForm): LoanFormResult {
  const errors: Partial<Record<keyof LoanForm, string>> = {};
  const need = <K extends keyof LoanForm>(k: K, msg: string) => {
    if (!String(form[k]).trim()) errors[k] = msg;
  };
  need("name", "Dê um nome ao empréstimo.");
  need("bankName", "Indique o banco.");
  need("bankAccountId", "Escolha a conta onde a prestação é debitada.");
  if (form.debitDescription.trim().length < 3) errors.debitDescription = "Indique o texto do débito no extrato (ex.: COBRANCA PRESTACAO).";

  const principalCents = toCents(form.principal);
  if (!principalCents || principalCents <= 0) errors.principal = "Montante em falta.";
  const tanPct = parseNumber(form.tanPct);
  if (tanPct === null || tanPct < 0 || tanPct > 100) errors.tanPct = "TAN em falta.";
  const grace = parseNumber(form.graceMonths);
  if (grace === null || !Number.isInteger(grace) || grace < 0) errors.graceMonths = "Meses de carência inválidos.";
  const amort = parseNumber(form.amortizationMonths);
  if (amort === null || !Number.isInteger(amort) || amort < 1) errors.amortizationMonths = "Número de prestações em falta.";
  const dueDay = parseNumber(form.dueDay);
  if (dueDay === null || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) errors.dueDay = "Dia entre 1 e 31.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.contractDate)) errors.contractDate = "Data da contratação em falta.";
  const firstDueDate = form.firstDueDate || (form.contractDate && dueDay ? suggestFirstDueDate(form.contractDate, dueDay) : "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)) errors.firstDueDate = "Data da 1.ª prestação em falta.";
  else if (form.contractDate && firstDueDate <= form.contractDate) errors.firstDueDate = "A 1.ª prestação tem de ser depois da contratação.";

  const optional = (raw: string, key: keyof LoanForm, cents = false): number => {
    const v = cents ? toCents(raw) : parseNumber(raw);
    if (v === null && raw.trim()) errors[key] = "Valor inválido.";
    return v ?? 0;
  };
  const fees = {
    openingFeePct: optional(form.openingFeePct, "openingFeePct"),
    openingFeeMinCents: optional(form.openingFeeMin, "openingFeeMin", true),
    monitoringFeePct: optional(form.monitoringFeePct, "monitoringFeePct"),
    monitoringFeeMinCents: optional(form.monitoringFeeMin, "monitoringFeeMin", true),
    processingFeeCents: optional(form.processingFee, "processingFee", true),
    stampCreditPct: optional(form.stampCreditPct, "stampCreditPct"),
    stampFeesPct: optional(form.stampFeesPct, "stampFeesPct"),
  };
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const text = (s: string) => (s.trim() ? s.trim() : null);
  return {
    ok: true,
    identity: { name: form.name.trim(), bankName: form.bankName.trim(), product: text(form.product), reference: text(form.reference), bankAccountId: form.bankAccountId, debitDescription: form.debitDescription.trim() },
    terms: {
      principalCents: principalCents!,
      rateKind: form.variableRate ? "variable" : "fixed",
      fixedSpreadPct: form.variableRate ? parseNumber(form.spreadPct) : null,
      indexName: form.variableRate ? text(form.indexName) : null,
      indexPct: form.variableRate ? parseNumber(form.indexPct) : null,
      tanPct: tanPct!,
      graceMonths: grace!,
      amortizationMonths: amort!,
      modality: form.modality,
      contractDate: form.contractDate,
      firstDueDate,
      dueDay: dueDay!,
      ...fees,
    },
  };
}
