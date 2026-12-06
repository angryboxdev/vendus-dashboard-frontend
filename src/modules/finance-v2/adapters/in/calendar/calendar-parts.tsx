import { useState } from "react";
import { AppIcon, Button, IconRepeat } from "../../../../../components/ui/index.ts";
import type { Holiday } from "../../../domain/entities/holiday.ts";
import type { CalendarDay, PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { dmy, eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { PaymentStateBadge } from "../PaymentStateBadge.tsx";
import { longDay, money, shortEur } from "./calendar-format.ts";
import { weekdayShort } from "../format.ts";

/** Partes comuns aos três protótipos do calendário (faixa de atrasadas, painel do dia, chips). */

export interface Selection {
  isSelected: (key: string) => boolean;
  toggle: (key: string) => void;
}

/** Um pagamento num dia: nome e valor; previsto tracejado com «≈»; em atraso com um ponto vermelho (sem contorno). */
export function ItemChip({ item, onClick, late = false }: { item: PayableItem; onClick?: () => void; late?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${late ? "Em atraso · " : ""}${item.payeeName} · ${item.reference} · ${money(item)}`}
      className={`flex w-full min-w-0 items-center gap-1 rounded-md border border-line-subtle bg-white/70 px-1.5 py-0.5 text-left text-[11px] leading-4 hover:border-brand-500 ${item.estimated ? "fv2-estimated" : ""}`}
    >
      {late && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" aria-hidden />}
      {item.kind === "occurrence" && <IconRepeat size={10} className="shrink-0 text-ink-muted" aria-label="Recorrência" />}
      <span className="min-w-0 flex-1 truncate text-ink">{item.payeeName}</span>
      <span className="shrink-0 tabular-nums text-ink-secondary">{item.estimated ? "≈" : ""}{shortEur(item.openCents)}</span>
    </button>
  );
}

/**
 * Linhas alinhadas (colunas fixas iguais em todas as listas): ☐ | Dia (vencimento: dia e dia da semana,
 * como na lista de faturas — 2026-12-06) | A quem | Estado | Valor.
 */
const ROW = "grid grid-cols-[36px_56px_minmax(0,1fr)_170px_120px] items-center divide-x divide-line-subtle/70";

export function ItemRows({ items, selection, onOpen, selectable = true }: { items: PayableItem[]; selection: Selection; onOpen: (i: PayableItem) => void; selectable?: boolean }) {
  return (
    <ul className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-white/50">
      {items.map((i) => (
        <li key={i.key} className={`${ROW} text-sm ${i.estimated ? "fv2-estimated" : ""}`}>
          <span className="flex justify-center py-2">
            {selectable && i.openCents > 0 && <input type="checkbox" aria-label={`Selecionar ${i.reference}`} checked={selection.isSelected(i.key)} onChange={() => selection.toggle(i.key)} />}
          </span>
          <span className="py-2 text-center" title={i.dueDate ? `Vencimento: ${dmy(i.dueDate)}` : "Sem vencimento"}>
            {i.dueDate ? (
              <>
                <span className="block text-base font-semibold leading-5 tabular-nums text-navy-900">{+i.dueDate.slice(8, 10)}</span>
                <span className="block text-[11px] leading-4 text-ink-muted">{weekdayShort(i.dueDate)}</span>
              </>
            ) : <span className="text-ink-muted">—</span>}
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
  const earlier = cal.overdue.earlier;
  const earlierNote = earlier.count > 0 ? `+ ${earlier.count} de antes (${eur(earlier.totalCents)})` : null;
  if (cal.overdue.items.length === 0) {
    // Nada em atraso neste período; os de antes ficam lembrados numa linha discreta.
    return earlierNote ? <p className="px-1 text-xs text-ink-secondary">Nada em atraso neste período · {earlierNote} — veja os meses anteriores.</p> : null;
  }
  const n = cal.overdue.items.length;
  return (
    <section className={`${GLASS_CARD} overflow-hidden`} aria-label="Em atraso">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden />
        <span className="font-semibold text-navy-900">Em atraso</span>
        <span className="text-sm text-ink-secondary">{n} {n === 1 ? "pagamento" : "pagamentos"}</span>
        <span className="ml-auto font-semibold tabular-nums text-red-700">{eur(cal.overdue.totalCents - cal.overdue.estimatedCents)}</span>
        {cal.overdue.estimatedCents > 0 && <span className="text-xs tabular-nums text-ink-muted">+ ≈ {eur(cal.overdue.estimatedCents)} previsto</span>}
        {earlierNote && <span className="text-xs tabular-nums text-ink-muted" title="Em atraso com vencimento antes do período à vista">{earlierNote}</span>}
        <span className="text-xs text-ink-muted">{open ? "Fechar" : "Ver"}</span>
      </button>
      {open && <div className="px-4 pb-4"><ItemRows items={[...cal.overdue.items].sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))} selection={selection} onOpen={onOpen} /></div>}
    </section>
  );
}

/**
 * Linhas do painel do dia (estreito): ☐ | fornecedor e, por baixo, referência + estado | valor. O nome
 * fica com a largura toda (2026-12-06: nas colunas largas da lista não se via nada).
 */
const PANEL_ROW = "grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2";

function PanelRows({ items, selection, onOpen, selectable = true }: { items: PayableItem[]; selection: Selection; onOpen: (i: PayableItem) => void; selectable?: boolean }) {
  return (
    <ul className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-white/50">
      {items.map((i) => (
        <li key={i.key} className={`${PANEL_ROW} py-2 pr-3 text-sm ${i.estimated ? "fv2-estimated" : ""}`}>
          <span className="flex justify-center">
            {selectable && i.openCents > 0 && <input type="checkbox" aria-label={`Selecionar ${i.reference}`} checked={selection.isSelected(i.key)} onChange={() => selection.toggle(i.key)} />}
          </span>
          <button type="button" onClick={() => onOpen(i)} className="min-w-0 text-left">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-navy-900 hover:underline" title={i.payeeName}>
              {i.kind === "occurrence" && <IconRepeat size={12} className="shrink-0 text-ink-muted" aria-label="Recorrência" />}
              <span className="truncate">{i.payeeName}</span>
            </span>
            <span className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-ink-secondary">
              <span className="truncate">{i.reference}{i.estimated ? " · previsto" : ""}</span>
              <PaymentStateBadge state={i.state} />
            </span>
          </button>
          <span className="text-right font-semibold tabular-nums text-ink">{money(i)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Painel do dia escolhido: o que vence e os já pagos (recolhidos). */
export function DayPanel({ day, holiday = null, selection, onOpen, onClose, onPayDay }: { day: CalendarDay; holiday?: Holiday | null; selection: Selection; onOpen: (i: PayableItem) => void; onClose: () => void; onPayDay: (items: PayableItem[]) => void }) {
  // Dia «tudo pago»: abre já com a lista dos pagos (é o que se quer ver ao clicar).
  const [showPaid, setShowPaid] = useState(day.allPaid);
  return (
    <aside className={`${GLASS_CARD} space-y-3 p-4`} aria-label={`Dia ${dmy(day.date)}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-navy-900">{longDay(day.date)}</p>
          {holiday && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-brand-600">
              <AppIcon name="holiday" size={12} /> Feriado: {holiday.name}
            </p>
          )}
          <p className="text-xs text-ink-secondary">
            {day.allPaid
              ? `Tudo pago · ${day.paid.length} ${day.paid.length === 1 ? "pagamento" : "pagamentos"}`
              : day.due.length
                ? `${day.due.length} a pagar · ${eur(day.totalCents)}`
                : day.overdue.length
                  ? `${day.overdue.length} em atraso · ${eur(day.overdueCents)}`
                  : "Nada a pagar neste dia"}
            {day.estimatedCents > 0 && ` (≈ ${eur(day.estimatedCents)} previsto)`}
          </p>
        </div>
        <Button size="sm" variant="tertiary" onClick={onClose}>Fechar</Button>
      </div>
      {day.overdue.length > 0 && (
        <>
          <PanelRows items={day.overdue} selection={selection} onOpen={onOpen} />
          <Button size="sm" variant="secondary" onClick={() => onPayDay(day.overdue)}>Pagar os em atraso deste dia</Button>
        </>
      )}
      {day.due.length > 0 && (
        <>
          <PanelRows items={day.due} selection={selection} onOpen={onOpen} />
          <Button size="sm" variant="secondary" onClick={() => onPayDay(day.due)}>Pagar tudo deste dia</Button>
        </>
      )}
      {day.paid.length > 0 && (
        <div>
          <button type="button" className="text-xs font-medium text-ink-secondary hover:underline" onClick={() => setShowPaid(!showPaid)}>
            {showPaid ? "Esconder" : "Ver"} {day.paid.length} {day.paid.length === 1 ? "paga" : "pagas"}
          </button>
          {showPaid && <div className="mt-2"><PanelRows items={day.paid} selection={selection} onOpen={onOpen} selectable={false} /></div>}
        </div>
      )}
    </aside>
  );
}

/** Resumo do período: a pagar (e previsto) e em atraso. Sem saldo previsto (2026-12-06). */
export function PeriodSummary({ cal }: { cal: PaymentCalendar }) {
  return (
    <div className="grid grid-cols-2 gap-3" aria-label="Resumo do período">
      <Stat label="A pagar no período" value={eur(cal.totalCents - cal.estimatedCents)} note={cal.estimatedCents ? `+ ≈ ${eur(cal.estimatedCents)} previsto` : undefined} />
      <Stat
        label="Em atraso neste período"
        value={eur(cal.overdue.totalCents - cal.overdue.estimatedCents)}
        tone={cal.overdue.totalCents ? "danger" : undefined}
        note={[
          cal.overdue.estimatedCents ? `+ ≈ ${eur(cal.overdue.estimatedCents)} previsto` : "",
          cal.overdue.earlier.count ? `+ ${cal.overdue.earlier.count} de antes (${eur(cal.overdue.earlier.totalCents)})` : "",
          cal.noDue.length ? `${cal.noDue.length} sem vencimento` : "",
        ].filter(Boolean).join(" · ") || undefined}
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
