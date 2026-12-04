import type { PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { ItemChip } from "./calendar-parts.tsx";
import { DOW_SHORT, dayNum, shortEur } from "./calendar-format.ts";

/**
 * Protótipo C · «Mapa + semana»: à esquerda o mês num mapa de calor compacto (cor = quanto se paga;
 * contorno vermelho = saldo abaixo do limite); à direita a semana escolhida em sete colunas, com tudo
 * o que vence em cada dia. Vê-se o mês de relance e trabalha-se a semana.
 */
export function CalendarHeatC({ cal, selectedDay, onSelectDay, showPaid, onOpen }: { cal: PaymentCalendar; selectedDay: string | null; onSelectDay: (d: string) => void; showPaid: boolean; onOpen: (i: PayableItem) => void }) {
  // Sem dia escolhido: a semana do próximo pagamento (a partir de hoje); senão hoje; senão o 1.º dia do mês.
  const nextDue = cal.days.find((d) => d.inScope && !d.isPast && d.due.length > 0)?.date;
  const focus = selectedDay && cal.days.some((d) => d.date === selectedDay) ? selectedDay : (nextDue ?? cal.days.find((d) => d.isToday && d.inScope)?.date ?? cal.days.find((d) => d.inScope)!.date);
  const idx = cal.days.findIndex((d) => d.date === focus);
  const week = cal.days.slice(idx - (idx % 7), idx - (idx % 7) + 7);
  const weekTotal = week.reduce((s, d) => s + d.totalCents, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <section className={`${GLASS_CARD} p-4`} aria-label="Mapa do mês">
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-ink-muted">
          {DOW_SHORT.map((d) => <span key={d}>{d.slice(0, 1)}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cal.days.map((d) => {
            const inWeek = week.some((w) => w.date === d.date);
            return (
              <button
                key={d.date}
                type="button"
                aria-label={`Dia ${dayNum(d.date)}${d.totalCents ? `, ${eur(d.totalCents)}` : ""}`}
                onClick={() => onSelectDay(d.date)}
                title={d.totalCents ? `${dayNum(d.date)}: ${eur(d.totalCents)}${d.balanceCents !== null ? ` · saldo ${eur(d.balanceCents)}` : ""}` : String(dayNum(d.date))}
                className={[
                  "relative grid aspect-square place-items-center rounded-md border text-[11px] tabular-nums",
                  d.load ? `fv2-heat-${d.load}` : "bg-white/40",
                  d.inScope ? "" : "opacity-35",
                  d.belowThreshold ? "fv2-low-ring" : "",
                  inWeek ? "border-brand-500" : "border-line-subtle",
                  d.date === focus ? "ring-2 ring-brand-500" : "",
                  d.isToday ? "font-bold text-brand-600" : "text-navy-900",
                ].join(" ")}
              >
                {dayNum(d.date)}
                {d.overdueMarks > 0 && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center gap-1 text-[10px] text-ink-muted">
          <span>menos</span>
          {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`h-3 w-3 rounded-sm border border-line-subtle ${l ? `fv2-heat-${l}` : "bg-white/40"}`} />)}
          <span>mais</span>
          <span className="ml-auto inline-flex items-center gap-1"><span className="fv2-low-ring h-3 w-3 rounded-sm" /> saldo baixo</span>
        </div>
      </section>

      <section className={`${GLASS_CARD} overflow-hidden`} aria-label="Semana">
        <div className="flex items-baseline justify-between border-b border-line-subtle px-4 py-2.5 text-sm">
          <span className="font-semibold text-navy-900">Semana de {dayNum(week[0]!.date)} a {dayNum(week[6]!.date)}</span>
          <span className="tabular-nums text-ink-secondary">{weekTotal ? `${eur(weekTotal)} a pagar` : "nada a pagar"}</span>
        </div>
        <div className="grid min-h-[360px] grid-cols-7 divide-x divide-line-subtle">
          {week.map((d, k) => (
            <div key={d.date} className={`flex min-w-0 flex-col gap-1 p-1.5 ${d.date === focus ? "bg-brand-50/50" : ""}`}>
              <button type="button" onClick={() => onSelectDay(d.date)} className="flex items-baseline justify-between gap-1 px-0.5 text-left">
                <span className={`text-xs ${d.isToday ? "font-bold text-brand-600" : "text-ink-secondary"}`}>{DOW_SHORT[k]} {dayNum(d.date)}</span>
                {d.totalCents > 0 && <span className="text-[11px] font-semibold tabular-nums text-navy-900">{shortEur(d.totalCents)}</span>}
              </button>
              {d.due.map((i) => <ItemChip key={i.key} item={i} onClick={() => onOpen(i)} stacked />)}
              {showPaid && d.paid.length > 0 && <span className="px-1 text-[11px] text-emerald-700">✓ {d.paid.length} {d.paid.length === 1 ? "paga" : "pagas"}</span>}
              {d.overdueMarks > 0 && <span className="px-1 text-[11px] text-red-700">{d.overdueMarks} em atraso</span>}
              {d.balanceCents !== null && (
                <span className={`mt-auto border-t border-line-subtle pt-1 text-right text-[10px] tabular-nums ${d.belowThreshold ? "fv2-low font-semibold" : "text-ink-muted"}`}>saldo {shortEur(d.balanceCents)}</span>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
