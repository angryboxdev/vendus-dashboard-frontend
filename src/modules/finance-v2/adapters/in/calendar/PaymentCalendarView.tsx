import { useEffect, useMemo, useState } from "react";
import type { Holiday } from "../../../domain/entities/holiday.ts";
import { useFinanceV2Module } from "../../../finance-v2.module.tsx";
import { Button, IconChevronLeft, IconChevronRight } from "../../../../../components/ui/index.ts";
import { buildPaymentCalendar, calendarTitle, shiftAnchor, type CalendarScope } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { GlassSegmented } from "../GlassSegmented.tsx";
import { CalendarGrid } from "./CalendarGrid.tsx";
import { DayPanel, OverdueBand, PeriodSummary, type Selection } from "./calendar-parts.tsx";

/**
 * Calendário de pagamentos: outra forma de ver «A pagar» e as faturas («Lista | Calendário»).
 * Faixa «Em atraso» no topo, mês ou semana, painel do dia, seleção e pagamento em lote pelo mesmo
 * diálogo da lista e carga do dia. Desenho escolhido: grelha (protótipo A, 2026-12-04; o fluxo de caixa
 * e o mapa + semana foram experimentados e retirados). Sem saldo previsto (2026-12-06, decisão do
 * utilizador: num restaurante o dinheiro entra todos os dias, sem entradas programadas — só as saídas).
 */
export function PaymentCalendarView({ items, today, initialAnchor, onAnchorChange, onOpen, onPay }: {
  items: PayableItem[];
  today: string;
  /** Dia em que abre (ex.: o mês da lista de faturas); sem ele, hoje. */
  initialAnchor?: string;
  /** Avisado quando se muda de mês/semana, para o ecrã que o contém acompanhar. */
  onAnchorChange?: (anchor: string) => void;
  onOpen: (i: PayableItem) => void;
  onPay: (items: PayableItem[]) => void;
}) {
  const [scope, setScope] = useState<CalendarScope>("month");
  const [anchor, setAnchorState] = useState(initialAnchor ?? today);
  const setAnchor = (a: string) => {
    setAnchorState(a);
    onAnchorChange?.(a);
  };
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const mod = useFinanceV2Module();
  const effectiveScope = scope;
  const cal = useMemo(() => buildPaymentCalendar(items, { scope: effectiveScope, anchor, today, balance: null, thresholdCents: 0 }), [items, effectiveScope, anchor, today]);
  // Feriados da empresa nos dias da grelha (só informação: sem eles, o calendário funciona igual).
  const [holidays, setHolidays] = useState<{ key: string; byDay: ReadonlyMap<string, Holiday> }>({ key: "", byDay: new Map() });
  const rangeKey = `${cal.from}|${cal.to}`;
  useEffect(() => {
    let alive = true;
    void mod.listHolidays.execute(cal.from, cal.to).then((list) => alive && setHolidays({ key: rangeKey, byDay: new Map(list.map((h) => [h.date, h])) }));
    return () => {
      alive = false;
    };
  }, [mod, cal.from, cal.to, rangeKey]);
  const holidayByDay = holidays.key === rangeKey ? holidays.byDay : new Map<string, Holiday>();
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
        <GlassSegmented<CalendarScope> label="Vista do calendário" size="sm" value={scope} onChange={(s) => { setScope(s); setSelectedDay(null); }} items={[{ key: "month", label: "Mês" }, { key: "week", label: "Semana" }]} />
        <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
          <input type="checkbox" checked={showPaid} onChange={(e) => setShowPaid(e.target.checked)} /> Mostrar pagas
        </label>
      </div>

      <PeriodSummary cal={cal} />
      <OverdueBand cal={cal} selection={selection} onOpen={onOpen} />

      <div className={day ? "grid gap-4 xl:grid-cols-[minmax(0,1fr)_440px]" : "space-y-4"}>
        <CalendarGrid cal={cal} holidays={holidayByDay} selectedDay={selectedDay} onSelectDay={setSelectedDay} showPaid={showPaid} onOpen={onOpen} />
        {day && <DayPanel key={day.date} day={day} holiday={holidayByDay.get(day.date) ?? null} selection={selection} onOpen={onOpen} onClose={() => setSelectedDay(null)} onPayDay={pay} />}
      </div>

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
