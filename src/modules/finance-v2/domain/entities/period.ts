/**
 * Período comum a todo o financeiro (Q24): mês, trimestre ou ano. Fica guardado ao mudar de página.
 * (Intervalo livre fica para depois — o protótipo cobre os três casos do dia a dia.)
 */

export type PeriodKind = "month" | "quarter" | "year";

export interface Period {
  kind: PeriodKind;
  year: number;
  /** Mês 1–12 ou trimestre 1–4; ignorado no ano. */
  index: number;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function currentPeriod(todayYmd: string, kind: PeriodKind = "month"): Period {
  const year = +todayYmd.slice(0, 4);
  const month = +todayYmd.slice(5, 7);
  if (kind === "quarter") return { kind, year, index: Math.ceil(month / 3) };
  if (kind === "year") return { kind, year, index: 1 };
  return { kind, year, index: month };
}

/** Primeiro e último dia (YYYY-MM-DD, inclusivo). */
export function periodBounds(p: Period): { from: string; to: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (p.kind === "year") return { from: `${p.year}-01-01`, to: `${p.year}-12-31` };
  const firstMonth = p.kind === "quarter" ? (p.index - 1) * 3 + 1 : p.index;
  const lastMonth = p.kind === "quarter" ? firstMonth + 2 : firstMonth;
  return { from: `${p.year}-${pad(firstMonth)}-01`, to: `${p.year}-${pad(lastMonth)}-${pad(lastDay(p.year, lastMonth))}` };
}

export function inPeriod(p: Period, ymd: string): boolean {
  const { from, to } = periodBounds(p);
  return ymd >= from && ymd <= to;
}

export function shiftPeriod(p: Period, delta: number): Period {
  if (p.kind === "year") return { ...p, year: p.year + delta };
  const size = p.kind === "quarter" ? 4 : 12;
  const zero = p.year * size + (p.index - 1) + delta;
  return { kind: p.kind, year: Math.floor(zero / size), index: (zero % size) + 1 };
}

export function periodLabel(p: Period): string {
  if (p.kind === "year") return String(p.year);
  if (p.kind === "quarter") return `${p.index}.º trimestre ${p.year}`;
  const m = MONTHS[p.index - 1]!;
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${p.year}`;
}
