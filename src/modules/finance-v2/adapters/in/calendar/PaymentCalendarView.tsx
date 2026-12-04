import { useMemo, useState } from "react";
import { Button, FIELD, IconChevronLeft, IconChevronRight } from "../../../../../components/ui/index.ts";
import { buildPaymentCalendar, calendarTitle, shiftAnchor, type BankBalance, type CalendarScope } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { GlassSegmented } from "../GlassSegmented.tsx";
import { CalendarFlowB } from "./CalendarFlowB.tsx";
import { CalendarGridA } from "./CalendarGridA.tsx";
import { CalendarHeatC } from "./CalendarHeatC.tsx";
import type { CalendarVariant } from "./calendar-format.ts";
import { DayPanel, OverdueBand, PeriodSummary, type Selection } from "./calendar-parts.tsx";

const VARIANT_KEY = "finance-v2.calendarVariant";
const THRESHOLD_KEY = "finance-v2.calendarThreshold";

function stored<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const v = sessionStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function storedNumber(key: string): number {
  try {
    const n = Number(sessionStorage.getItem(key));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function remember(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* sem armazenamento */
  }
}

/**
 * Calendário de pagamentos: outra forma de ver «A pagar» e as faturas («Lista | Calendário»).
 * Faixa «Em atraso» no topo, mês ou semana, painel do dia, seleção e pagamento em lote pelo mesmo
 * diálogo da lista, saldo previsto com limite e carga do dia. Os três protótipos partilham isto tudo.
 */
export function PaymentCalendarView({ items, today, balance, onOpen, onPay, initialVariant }: {
  items: PayableItem[];
  today: string;
  balance: BankBalance | null;
  onOpen: (i: PayableItem) => void;
  onPay: (items: PayableItem[]) => void;
  /** Protótipo pedido no link (senão o último escolhido nesta sessão). */
  initialVariant?: CalendarVariant | undefined;
}) {
  const [variant, setVariantState] = useState<CalendarVariant>(() => initialVariant ?? stored<CalendarVariant>(VARIANT_KEY, "grid", ["grid", "flow", "heat"]));
  const [scope, setScope] = useState<CalendarScope>("month");
  const [anchor, setAnchor] = useState(today);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [threshold, setThreshold] = useState<number>(() => storedNumber(THRESHOLD_KEY));
  const [selected, setSelected] = useState<string[]>([]);

  const setVariant = (v: CalendarVariant) => {
    setVariantState(v);
    remember(VARIANT_KEY, v);
  };
  const effectiveScope: CalendarScope = variant === "heat" ? "month" : scope;
  const cal = useMemo(() => buildPaymentCalendar(items, { scope: effectiveScope, anchor, today, balance, thresholdCents: threshold }), [items, effectiveScope, anchor, today, balance, threshold]);
  const selection: Selection = {
    isSelected: (k) => selected.includes(k),
    toggle: (k) => setSelected(selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k]),
  };
  const selectedItems = items.filter((i) => selected.includes(i.key) && i.openCents > 0);
  const day = selectedDay ? cal.days.find((d) => d.date === selectedDay) : undefined;
  const pay = (xs: PayableItem[]) => {
    onPay(xs);
    setSelected([]);
  };
  const move = (step: number) => {
    setAnchor(shiftAnchor(effectiveScope, anchor, step));
    setSelectedDay(null);
  };

  return (
    <div className="space-y-4">
      <div className={`${GLASS_CARD} flex flex-wrap items-center gap-2 p-3`}>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Anterior" onClick={() => move(-1)} className="rounded-lg p-1.5 hover:bg-surface-soft"><IconChevronLeft size={16} /></button>
          <h2 className="min-w-44 text-center text-sm font-semibold capitalize text-navy-900">{calendarTitle(effectiveScope, anchor)}</h2>
          <button type="button" aria-label="Seguinte" onClick={() => move(1)} className="rounded-lg p-1.5 hover:bg-surface-soft"><IconChevronRight size={16} /></button>
          <Button size="sm" variant="tertiary" onClick={() => { setAnchor(today); setSelectedDay(today); }}>Hoje</Button>
        </div>
        {variant !== "heat" && <GlassSegmented<CalendarScope> label="Vista do calendário" size="sm" value={scope} onChange={(s) => { setScope(s); setSelectedDay(null); }} items={[{ key: "month", label: "Mês" }, { key: "week", label: "Semana" }]} />}
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input type="checkbox" checked={showPaid} onChange={(e) => setShowPaid(e.target.checked)} /> Mostrar pagas
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          Alerta se o saldo ficar abaixo de
          <select
            aria-label="Limite do saldo"
            className={`${FIELD} w-28 py-1 text-xs`}
            value={threshold}
            onChange={(e) => {
              setThreshold(Number(e.target.value));
              remember(THRESHOLD_KEY, e.target.value);
            }}
          >
            {[0, 100_000, 250_000, 500_000, 1_000_000].map((v) => <option key={v} value={v}>{eur(v)}</option>)}
          </select>
        </label>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-medium text-ink-muted">Protótipo</span>
          <GlassSegmented<CalendarVariant> label="Protótipo do calendário" size="sm" value={variant} onChange={setVariant} items={[{ key: "grid", label: "A · Grelha" }, { key: "flow", label: "B · Fluxo de caixa" }, { key: "heat", label: "C · Mapa + semana" }]} />
        </div>
      </div>

      <PeriodSummary cal={cal} balanceAsOf={balance?.asOf ?? null} thresholdCents={threshold} />
      <OverdueBand cal={cal} selection={selection} onOpen={onOpen} />

      {variant === "flow" ? (
        <CalendarFlowB cal={cal} thresholdCents={threshold} selectedDay={selectedDay} onSelectDay={setSelectedDay} showPaid={showPaid} selection={selection} onOpen={onOpen} onPayDay={pay} />
      ) : (
        <div className={day && variant === "grid" ? "grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]" : "space-y-4"}>
          {variant === "grid" ? (
            <CalendarGridA cal={cal} selectedDay={selectedDay} onSelectDay={setSelectedDay} showPaid={showPaid} onOpen={onOpen} />
          ) : (
            <CalendarHeatC cal={cal} selectedDay={selectedDay} onSelectDay={setSelectedDay} showPaid={showPaid} onOpen={onOpen} />
          )}
          {day && <DayPanel key={day.date} day={day} selection={selection} onOpen={onOpen} onClose={() => setSelectedDay(null)} onPayDay={pay} />}
        </div>
      )}

      {selectedItems.length > 0 && (
        <div className="sticky bottom-4 z-10 flex justify-center">
          <div className="fv2-pill flex items-center gap-4 rounded-full px-5 py-2 shadow-pop">
            <span className="text-sm text-navy-900">
              {selectedItems.length} {selectedItems.length === 1 ? "selecionado" : "selecionados"} · <span className="font-semibold tabular-nums">{eur(selectedItems.reduce((s, i) => s + i.openCents, 0))}</span>
            </span>
            <Button size="sm" variant="tertiary" onClick={() => setSelected([])}>Limpar</Button>
            <Button size="sm" variant="primary" onClick={() => pay(selectedItems)}>Registar pagamento</Button>
          </div>
        </div>
      )}
    </div>
  );
}
