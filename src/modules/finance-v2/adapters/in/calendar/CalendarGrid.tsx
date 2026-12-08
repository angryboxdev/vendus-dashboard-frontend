import type { PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { AppIcon, IconCheck } from "../../../../../components/ui/index.ts";
import type { Holiday } from "../../../domain/entities/holiday.ts";
import { GLASS_CARD } from "../glass.ts";
import { ItemChip } from "./calendar-parts.tsx";
import { DOW_SHORT, dayNum, shortEur } from "./calendar-format.ts";

/**
 * Calendário em grelha (o desenho escolhido): o calendário clássico. Cada dia é uma célula com a cor da carga, até 3
 * pagamentos (nome e valor), «+n» e as pagas recolhidas. Na semana, as células crescem e mostram tudo.
 */
export function CalendarGrid({ cal, holidays, selectedDay, onSelectDay, showPaid, onOpen }: { cal: PaymentCalendar; holidays: ReadonlyMap<string, Holiday>; selectedDay: string | null; onSelectDay: (d: string) => void; showPaid: boolean; onOpen: (i: PayableItem) => void }) {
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
          const extra = d.overdue.length + d.due.length - max;
          const holiday = holidays.get(d.date);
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
                selectedDay === d.date ? "ring-2 ring-inset ring-brand-500" : "hover:bg-white/40",
              ].join(" ")}
            >
              <div className="flex items-center gap-1">
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs tabular-nums ${d.isToday ? "bg-brand-600 font-semibold text-white" : d.isPast ? "text-ink-muted" : "text-navy-900"}`}>{dayNum(d.date)}</span>
                {/* Feriado: bandeirinha discreta com o nome ao passar o rato (na semana, o nome por escrito). */}
                {holiday && (
                  <span className="inline-flex min-w-0 items-center gap-1 text-brand-600" title={`Feriado: ${holiday.name}`}>
                    <AppIcon name="holiday" size={11} />
                    {week ? <span className="truncate text-[11px] text-ink-secondary">{holiday.name}</span> : <span className="sr-only">Feriado: {holiday.name}</span>}
                  </span>
                )}
                {d.allPaid && (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-50 text-emerald-600" title="Todos os pagamentos deste dia estão pagos">
                    <IconCheck size={11} />
                    <span className="sr-only">Tudo pago</span>
                  </span>
                )}
                {d.totalCents + d.overdueCents > 0 && <span className="ml-auto text-[11px] font-semibold tabular-nums text-navy-900">{shortEur(d.totalCents + d.overdueCents)}</span>}
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                {/* Atrasados pelo nome no dia em que venceram (antes só uma bolinha), depois os a vencer. */}
                {[...d.overdue, ...d.due].slice(0, max).map((i) => (
                  <ItemChip key={i.key} item={i} late={d.overdue.includes(i)} onClick={() => onOpen(i)} />
                ))}
                {extra > 0 && <span className="px-1 text-[11px] text-ink-secondary">+{extra} mais</span>}
                {showPaid && d.paid.length > 0 && <span className="px-1 text-[11px] text-emerald-700">✓ {d.paid.length} {d.paid.length === 1 ? "paga" : "pagas"}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
