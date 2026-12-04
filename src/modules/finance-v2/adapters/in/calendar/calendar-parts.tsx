import { useState } from "react";
import { Button } from "../../../../../components/ui/index.ts";
import type { CalendarDay, PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { dmy, eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { PaymentStateBadge } from "../PaymentStateBadge.tsx";
import { longDay, money, shortEur } from "./calendar-format.ts";

/** Partes comuns aos três protótipos do calendário (faixa de atrasadas, painel do dia, chips). */

export interface Selection {
  isSelected: (key: string) => boolean;
  toggle: (key: string) => void;
}

/** Um pagamento num dia: nome e valor; previsto tracejado com «≈». */
export function ItemChip({ item, onClick, stacked = false }: { item: PayableItem; onClick?: () => void; stacked?: boolean }) {
  if (stacked) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`${item.payeeName} · ${item.reference} · ${money(item)}`}
        className={`w-full min-w-0 rounded-lg border border-line-subtle bg-white/70 px-2 py-1.5 text-left text-xs hover:border-brand-500 ${item.estimated ? "fv2-estimated" : ""}`}
      >
        <span className="line-clamp-2 font-medium leading-4 text-navy-900">{item.payeeName}</span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-secondary">{item.reference}</span>
        <span className="mt-0.5 block font-semibold tabular-nums text-ink">{money(item)}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${item.payeeName} · ${item.reference} · ${money(item)}`}
      className={`flex w-full min-w-0 items-center gap-1 rounded-md border border-line-subtle bg-white/70 px-1.5 py-0.5 text-left text-[11px] leading-4 hover:border-brand-500 ${item.estimated ? "fv2-estimated" : ""}`}
    >
      <span className="min-w-0 flex-1 truncate text-ink">{item.payeeName}</span>
      <span className="shrink-0 tabular-nums text-ink-secondary">{item.estimated ? "≈" : ""}{shortEur(item.openCents)}</span>
    </button>
  );
}

/** Linhas alinhadas (colunas fixas iguais em todas as listas): ☐ | A quem | Estado | Valor. */
const ROW = "grid grid-cols-[36px_minmax(0,1fr)_170px_120px] items-center divide-x divide-line-subtle/70";

export function ItemRows({ items, selection, onOpen, selectable = true }: { items: PayableItem[]; selection: Selection; onOpen: (i: PayableItem) => void; selectable?: boolean }) {
  return (
    <ul className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-white/50">
      {items.map((i) => (
        <li key={i.key} className={`${ROW} text-sm ${i.estimated ? "fv2-estimated" : ""}`}>
          <span className="flex justify-center py-2">
            {selectable && i.openCents > 0 && <input type="checkbox" aria-label={`Selecionar ${i.reference}`} checked={selection.isSelected(i.key)} onChange={() => selection.toggle(i.key)} />}
          </span>
          <button type="button" onClick={() => onOpen(i)} className="min-w-0 px-3 py-2 text-left hover:underline">
            <span className="block truncate font-medium text-navy-900">{i.payeeName}</span>
            <span className="block truncate text-xs text-ink-secondary">{i.reference}{i.estimated ? " · previsto" : ""}</span>
          </button>
          <span className="px-3 py-2"><PaymentStateBadge state={i.state} /></span>
          <span className="px-3 py-2 text-right font-semibold tabular-nums text-ink">{money(i)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Faixa «Em atraso» (Q4): sempre no topo, com total; abre a lista para pagar. */
export function OverdueBand({ cal, selection, onOpen }: { cal: PaymentCalendar; selection: Selection; onOpen: (i: PayableItem) => void }) {
  const [open, setOpen] = useState(false);
  if (cal.overdue.items.length === 0) return null;
  const n = cal.overdue.items.length;
  return (
    <section className={`${GLASS_CARD} overflow-hidden`} aria-label="Em atraso">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden />
        <span className="font-semibold text-navy-900">Em atraso</span>
        <span className="text-sm text-ink-secondary">{n} {n === 1 ? "pagamento" : "pagamentos"}</span>
        <span className="ml-auto font-semibold tabular-nums text-red-700">{eur(cal.overdue.totalCents - cal.overdue.estimatedCents)}</span>
        {cal.overdue.estimatedCents > 0 && <span className="text-xs tabular-nums text-ink-muted">+ ≈ {eur(cal.overdue.estimatedCents)} previsto</span>}
        <span className="text-xs text-ink-muted">{open ? "Fechar" : "Ver"}</span>
      </button>
      {open && <div className="px-4 pb-4"><ItemRows items={[...cal.overdue.items].sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))} selection={selection} onOpen={onOpen} /></div>}
    </section>
  );
}

/** Painel do dia escolhido: o que vence, saldo ao fim do dia e os já pagos (recolhidos). */
export function DayPanel({ day, selection, onOpen, onClose, onPayDay }: { day: CalendarDay; selection: Selection; onOpen: (i: PayableItem) => void; onClose: () => void; onPayDay: (items: PayableItem[]) => void }) {
  const [showPaid, setShowPaid] = useState(false);
  return (
    <aside className={`${GLASS_CARD} space-y-3 p-4`} aria-label={`Dia ${dmy(day.date)}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-navy-900">{longDay(day.date)}</p>
          <p className="text-xs text-ink-secondary">
            {day.due.length ? `${day.due.length} a pagar · ${eur(day.totalCents)}` : "Nada a pagar neste dia"}
            {day.estimatedCents > 0 && ` (≈ ${eur(day.estimatedCents)} previsto)`}
          </p>
        </div>
        <Button size="sm" variant="tertiary" onClick={onClose}>Fechar</Button>
      </div>
      {day.balanceCents !== null && (
        <p className={`rounded-lg bg-surface-soft/60 px-3 py-2 text-sm ${day.belowThreshold ? "fv2-low font-semibold" : "text-ink"}`}>
          Saldo previsto ao fim do dia: <span className="tabular-nums">{eur(day.balanceCents)}</span>
          {day.belowThreshold && " — abaixo do limite"}
        </p>
      )}
      {day.overdueMarks > 0 && <p className="text-xs text-red-700">{day.overdueMarks} {day.overdueMarks === 1 ? "pagamento vencido" : "pagamentos vencidos"} neste dia — estão na faixa «Em atraso».</p>}
      {day.due.length > 0 && (
        <>
          <ItemRows items={day.due} selection={selection} onOpen={onOpen} />
          <Button size="sm" variant="secondary" onClick={() => onPayDay(day.due)}>Pagar tudo deste dia</Button>
        </>
      )}
      {day.paid.length > 0 && (
        <div>
          <button type="button" className="text-xs font-medium text-ink-secondary hover:underline" onClick={() => setShowPaid(!showPaid)}>
            {showPaid ? "Esconder" : "Ver"} {day.paid.length} {day.paid.length === 1 ? "paga" : "pagas"}
          </button>
          {showPaid && <div className="mt-2"><ItemRows items={day.paid} selection={selection} onOpen={onOpen} selectable={false} /></div>}
        </div>
      )}
    </aside>
  );
}

/** Resumo do período: a pagar, previsto e saldo previsto no fim (com o primeiro dia abaixo do limite). */
export function PeriodSummary({ cal, balanceAsOf, thresholdCents }: { cal: PaymentCalendar; balanceAsOf: string | null; thresholdCents: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo do período">
      <Stat label="A pagar no período" value={eur(cal.totalCents - cal.estimatedCents)} note={cal.estimatedCents ? `+ ≈ ${eur(cal.estimatedCents)} previsto` : undefined} />
      <Stat
        label="Em atraso"
        value={eur(cal.overdue.totalCents - cal.overdue.estimatedCents)}
        tone={cal.overdue.totalCents ? "danger" : undefined}
        note={[cal.overdue.estimatedCents ? `+ ≈ ${eur(cal.overdue.estimatedCents)} previsto` : "", cal.noDue.length ? `${cal.noDue.length} sem vencimento` : ""].filter(Boolean).join(" · ") || undefined}
      />
      <Stat
        label="Saldo previsto no fim"
        value={cal.endBalanceCents === null ? "—" : eur(cal.endBalanceCents)}
        tone={cal.endBalanceCents !== null && cal.endBalanceCents < thresholdCents ? "danger" : undefined}
        note={balanceAsOf ? `a partir do extrato de ${dmy(balanceAsOf)}${cal.estimatedInBalanceCents ? ` · inclui ≈ ${eur(cal.estimatedInBalanceCents)} estimados` : ""}` : "sem extratos importados"}
      />
      <Stat
        label="Abaixo do limite"
        value={cal.firstBelow ? dmy(cal.firstBelow) : "Não"}
        tone={cal.firstBelow ? "danger" : undefined}
        note={`limite: ${eur(thresholdCents)}`}
      />
    </div>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string | undefined; tone?: "danger" | undefined }) {
  return (
    <div className={`${GLASS_CARD} p-4`}>
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone === "danger" ? "fv2-low" : "text-navy-900"}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-muted">{note}</p>}
    </div>
  );
}
