import type { PayableItem } from "./payables.ts";
import { isOpen } from "./payables.ts";

/**
 * Calendário de pagamentos (2026-12-04): outra forma de ver «A pagar» (e as faturas), por dia de
 * vencimento. Funções puras; datas YYYY-MM-DD; valores em cêntimos.
 *
 * Decisões (recomendações aceites pelo utilizador):
 * - mês (semanas completas, segunda a domingo) e semana;
 * - em cada dia, o que vence nesse dia; os já pagos ficam à parte («3 pagas»);
 * - os atrasados aparecem no dia em que venceram, pelo nome (2026-12-06: a bolinha sozinha não dizia
 *   nada), e na faixa «Em atraso» — que mostra só os do período à vista; os de antes ficam contados
 *   (`overdue.earlier`) para não se perderem;
 * - um dia em que tudo o que vencia está pago fica «tudo pago» (`allPaid`);
 * - «carga do dia»: 0–4 pela quantia a pagar, relativa ao dia mais pesado do intervalo;
 * - saldo previsto: o saldo do último extrato menos as saídas previstas, dia a dia, a partir de hoje
 *   (os atrasados contam hoje — são para pagar já); inclui as estimativas, e diz quanto delas.
 */

export type CalendarScope = "month" | "week";

export interface BankBalance {
  balanceCents: number;
  /** YYYY-MM-DD: data do saldo (fim do último extrato). */
  asOf: string;
}

export interface CalendarDay {
  date: string;
  /** Pertence ao mês mostrado (na vista mês, os dias das semanas vizinhas aparecem atenuados). */
  inScope: boolean;
  isToday: boolean;
  isPast: boolean;
  /** Em aberto, a vencer neste dia (só hoje e futuro; os atrasados vão para a faixa). */
  due: PayableItem[];
  /** Já pagos (ou a confirmar no banco) com vencimento neste dia. */
  paid: PayableItem[];
  /** Em aberto, vencidos neste dia (dia passado): aparecem pelo nome, a vermelho discreto. */
  overdue: PayableItem[];
  /** = `overdue.length` (compatibilidade). */
  overdueMarks: number;
  overdueCents: number;
  /** Venciam pagamentos neste dia e estão todos pagos (nada em aberto). */
  allPaid: boolean;
  totalCents: number;
  estimatedCents: number;
  /** 0 = nada; 1–4 = carga relativa. */
  load: 0 | 1 | 2 | 3 | 4;
  /** Saldo previsto ao fim do dia (null antes de hoje ou sem saldo conhecido). */
  balanceCents: number | null;
  belowThreshold: boolean;
}

export interface PaymentCalendar {
  scope: CalendarScope;
  /** Primeiro e último dia da grelha. */
  from: string;
  to: string;
  days: CalendarDay[];
  /** Atrasados com vencimento no período à vista (+ quantos e quanto de antes dele). */
  overdue: { items: PayableItem[]; totalCents: number; estimatedCents: number; earlier: { count: number; totalCents: number } };
  noDue: PayableItem[];
  totalCents: number;
  estimatedCents: number;
  /** Primeiro dia (≥ hoje) em que o saldo previsto fica abaixo do limite. */
  firstBelow: string | null;
  /** Saldo previsto no fim do intervalo e quanto dele são estimativas. */
  endBalanceCents: number | null;
  estimatedInBalanceCents: number;
}

const DAY = 86_400_000;
const toUtc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => fromUtc(toUtc(ymd) + n * DAY);
/** 0 = segunda … 6 = domingo. */
const weekday = (ymd: string) => (new Date(toUtc(ymd)).getUTCDay() + 6) % 7;
export const startOfWeek = (ymd: string) => addDays(ymd, -weekday(ymd));

/** Grelha: mês = semanas completas que cobrem o mês da âncora; semana = segunda a domingo da âncora. */
export function calendarRange(scope: CalendarScope, anchor: string): { from: string; to: string; scopeFrom: string; scopeTo: string } {
  if (scope === "week") {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6), scopeFrom: from, scopeTo: addDays(from, 6) };
  }
  const first = `${anchor.slice(0, 7)}-01`;
  const next = toUtc(first) + 32 * DAY;
  const last = addDays(`${fromUtc(next).slice(0, 7)}-01`, -1);
  return { from: startOfWeek(first), to: addDays(startOfWeek(last), 6), scopeFrom: first, scopeTo: last };
}

/** Âncora do período seguinte/anterior. */
export function shiftAnchor(scope: CalendarScope, anchor: string, step: number): string {
  if (scope === "week") return addDays(anchor, 7 * step);
  const y = +anchor.slice(0, 4);
  const m = +anchor.slice(5, 7) - 1 + step;
  const d = new Date(Date.UTC(y, m, 1));
  return fromUtc(d.getTime());
}

function loadOf(total: number, max: number): CalendarDay["load"] {
  if (total <= 0 || max <= 0) return 0;
  const r = total / max;
  return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
}

export function buildPaymentCalendar(
  items: readonly PayableItem[],
  opts: { scope: CalendarScope; anchor: string; today: string; balance: BankBalance | null; thresholdCents: number },
): PaymentCalendar {
  const { scope, anchor, today, balance, thresholdCents } = opts;
  const range = calendarRange(scope, anchor);
  const open = items.filter(isOpen);
  const overdueItems = open.filter((i) => i.dueDate !== null && i.dueDate < today);
  const noDue = open.filter((i) => i.dueDate === null);
  const sum = (xs: readonly PayableItem[], estimated: boolean) => xs.filter((i) => i.estimated === estimated).reduce((s, i) => s + i.openCents, 0);

  const days: CalendarDay[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const onDay = items.filter((i) => i.dueDate === d && i.kind !== "credit_note");
    const due = d >= today ? onDay.filter(isOpen) : [];
    const late = d < today ? onDay.filter(isOpen) : [];
    const paid = onDay.filter((i) => !isOpen(i));
    days.push({
      date: d,
      inScope: d >= range.scopeFrom && d <= range.scopeTo,
      isToday: d === today,
      isPast: d < today,
      due,
      paid,
      overdue: late,
      overdueMarks: late.length,
      overdueCents: late.reduce((s, i) => s + i.openCents, 0),
      allPaid: paid.length > 0 && due.length === 0 && late.length === 0,
      totalCents: sum(due, false) + sum(due, true),
      estimatedCents: sum(due, true),
      load: 0,
      balanceCents: null,
      belowThreshold: false,
    });
  }
  const max = Math.max(0, ...days.filter((d) => d.inScope).map((d) => d.totalCents));
  for (const d of days) d.load = loadOf(d.totalCents, max);

  // Saldo previsto: parte do último saldo conhecido; tira o que vence entre essa data e hoje (ainda
  // em aberto = atrasado, conta hoje) e depois o que vence em cada dia.
  let firstBelow: string | null = null;
  let endBalance: number | null = null;
  let estimatedInBalance = 0;
  if (balance) {
    let running = balance.balanceCents - overdueItems.reduce((s, i) => s + i.openCents, 0);
    estimatedInBalance = sum(overdueItems, true);
    // Em aberto entre hoje e o início da grelha (quando a grelha começa no futuro).
    for (const i of open) {
      if (i.dueDate && i.dueDate >= today && i.dueDate < range.from) {
        running -= i.openCents;
        if (i.estimated) estimatedInBalance += i.openCents;
      }
    }
    for (const d of days) {
      if (d.date < today) continue;
      running -= d.totalCents;
      estimatedInBalance += d.estimatedCents;
      d.balanceCents = running;
      // Só se alerta dentro do período mostrado (os dias das semanas vizinhas ficam neutros).
      d.belowThreshold = d.inScope && running < thresholdCents;
      if (d.belowThreshold && !firstBelow && d.inScope) firstBelow = d.date;
    }
    endBalance = days.length && days[days.length - 1]!.balanceCents !== null ? days[days.length - 1]!.balanceCents : running;
  }

  const inScopeDays = days.filter((d) => d.inScope);
  // A faixa mostra os atrasados do período à vista; os de antes só contados.
  const inView = overdueItems.filter((i) => i.dueDate! >= range.scopeFrom && i.dueDate! <= range.scopeTo);
  const earlier = overdueItems.filter((i) => i.dueDate! < range.scopeFrom);
  return {
    scope,
    from: range.from,
    to: range.to,
    days,
    overdue: {
      items: inView,
      totalCents: inView.reduce((s, i) => s + i.openCents, 0),
      estimatedCents: sum(inView, true),
      earlier: { count: earlier.length, totalCents: earlier.reduce((s, i) => s + i.openCents, 0) },
    },
    noDue,
    totalCents: inScopeDays.reduce((s, d) => s + d.totalCents, 0),
    estimatedCents: inScopeDays.reduce((s, d) => s + d.estimatedCents, 0),
    firstBelow,
    endBalanceCents: endBalance,
    estimatedInBalanceCents: estimatedInBalance,
  };
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function calendarTitle(scope: CalendarScope, anchor: string): string {
  if (scope === "month") return `${MONTHS[+anchor.slice(5, 7) - 1]} ${anchor.slice(0, 4)}`;
  const from = startOfWeek(anchor);
  const to = addDays(from, 6);
  const f = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]!.slice(0, 3)}.`;
  return `${f(from)} – ${f(to)} ${to.slice(0, 4)}`;
}
