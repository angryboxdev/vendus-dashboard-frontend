import { IconChevronLeft, IconChevronRight } from "../../../../components/ui/index.ts";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { currentPeriod, periodLabel, shiftPeriod, type PeriodKind } from "../../domain/entities/period.ts";
import { todayYmd } from "./format.ts";
import { usePeriod } from "./period-context.tsx";

/** Seletor de período comum ao financeiro (Q24). */
export function PeriodSelector() {
  const { period, setPeriod } = usePeriod();
  const nav = "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-white text-ink-secondary transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <GlassSegmented<PeriodKind>
        label="Tipo de período"
        size="sm"
        value={period.kind}
        onChange={(kind) => setPeriod(currentPeriod(todayYmd(), kind))}
        items={[
          { key: "month", label: "Mês" },
          { key: "quarter", label: "Trimestre" },
          { key: "year", label: "Ano" },
        ]}
      />
      <div className="flex items-center gap-1">
        <button type="button" className={nav} aria-label="Período anterior" onClick={() => setPeriod(shiftPeriod(period, -1))}>
          <IconChevronLeft size={16} />
        </button>
        <span className="min-w-[9.5rem] text-center text-sm font-medium text-navy-900" aria-live="polite">{periodLabel(period)}</span>
        <button type="button" className={nav} aria-label="Período seguinte" onClick={() => setPeriod(shiftPeriod(period, 1))}>
          <IconChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
