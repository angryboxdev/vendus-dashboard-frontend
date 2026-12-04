import type { PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { GLASS_CARD } from "../glass.ts";
import { ItemChip } from "./calendar-parts.tsx";
import { DOW_SHORT, dayNum, shortEur } from "./calendar-format.ts";

/**
 * Calendário em grelha (o desenho escolhido): o calendário clássico. Cada dia é uma célula com a cor da carga, até 3
 * pagamentos (nome e valor), «+n», as pagas recolhidas e, em baixo, o saldo previsto (vermelho
 * abaixo do limite). Na semana, as células crescem e mostram tudo.
 */
export function CalendarGrid({ cal, selectedDay, onSelectDay, showPaid, onOpen }: { cal: PaymentCalendar; selectedDay: string | null; onSelectDay: (d: string) => void; showPaid: boolean; onOpen: (i: PayableItem) => void }) {
  const week = cal.scope === "week";
  const max = week ? 12 : 3;
  return (
    <section className={`${GLASS_CARD} overflow-hidden`} aria-label="Calendário em grelha">
      <div className="grid grid-cols-7 border-b border-line-subtle text-center text-xs font-medium text-ink-secondary">
        {DOW_SHORT.map((d, k) => (
          <span key={d} className={`py-2 ${k > 0 ? "border-l border-line-subtle" : ""}`}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cal.days.map((d, k) => {
          const extra = d.due.length - max;
          return (
            <div
              key={d.date}
              role="button"
              tabIndex={0}
              aria-label={`Dia ${dayNum(d.date)}`}
              aria-pressed={selectedDay === d.date}
              onClick={() => onSelectDay(d.date)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelectDay(d.date)}
              className={[
                "flex cursor-pointer flex-col gap-1 border-line-subtle p-1.5 text-left outline-none transition-colors",
                week ? "min-h-[320px]" : "min-h-[112px]",
                k % 7 > 0 ? "border-l" : "",
                k >= 7 ? "border-t" : "",
                d.load ? `fv2-heat-${d.load}` : "",
                d.inScope ? "" : "opacity-45",
                d.belowThreshold ? "fv2-low-ring" : "",
                selectedDay === d.date ? "ring-2 ring-inset ring-brand-500" : "hover:bg-white/40",
              ].join(" ")}
            >
              <div className="flex items-center gap-1">
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs tabular-nums ${d.isToday ? "bg-brand-600 font-semibold text-white" : d.isPast ? "text-ink-muted" : "text-navy-900"}`}>{dayNum(d.date)}</span>
                {d.overdueMarks > 0 && <span className="h-1.5 w-1.5 rounded-full bg-red-500" title="Venceu e está em atraso" aria-hidden />}
                {d.totalCents > 0 && <span className="ml-auto text-[11px] font-semibold tabular-nums text-navy-900">{shortEur(d.totalCents)}</span>}
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                {d.due.slice(0, max).map((i) => (
                  <ItemChip key={i.key} item={i} onClick={() => onOpen(i)} />
                ))}
                {extra > 0 && <span className="px-1 text-[11px] text-ink-secondary">+{extra} mais</span>}
                {showPaid && d.paid.length > 0 && <span className="px-1 text-[11px] text-emerald-700">✓ {d.paid.length} {d.paid.length === 1 ? "paga" : "pagas"}</span>}
              </div>
              {d.balanceCents !== null && d.inScope && (
                <span className={`mt-auto text-right text-[10px] tabular-nums ${d.belowThreshold ? "fv2-low font-semibold" : "text-ink-muted"}`} title="Saldo previsto ao fim do dia">
                  saldo {shortEur(d.balanceCents)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
