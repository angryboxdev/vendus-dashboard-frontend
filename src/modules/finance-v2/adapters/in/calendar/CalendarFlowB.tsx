import type { PaymentCalendar } from "../../../domain/services/payment-calendar.ts";
import type { PayableItem } from "../../../domain/services/payables.ts";
import { eur } from "../format.ts";
import { GLASS_CARD } from "../glass.ts";
import { ItemRows, type Selection } from "./calendar-parts.tsx";
import { dayNum, longDay, shortEur } from "./calendar-format.ts";

/**
 * Protótipo B · «Fluxo de caixa»: o saldo previsto à frente de tudo. Em cima, a linha do saldo dia a
 * dia (com o limite a tracejado) e as saídas de cada dia em barras; em baixo, a agenda — só os dias
 * com pagamentos, cada um com o saldo que fica. Pensado para «posso pagar isto hoje?».
 */
export function CalendarFlowB({ cal, thresholdCents, selectedDay, onSelectDay, showPaid, selection, onOpen, onPayDay }: {
  cal: PaymentCalendar;
  thresholdCents: number;
  selectedDay: string | null;
  onSelectDay: (d: string) => void;
  showPaid: boolean;
  selection: Selection;
  onOpen: (i: PayableItem) => void;
  onPayDay: (items: PayableItem[]) => void;
}) {
  const days = cal.days.filter((d) => d.inScope);
  const agenda = days.filter((d) => d.due.length > 0 || (showPaid && d.paid.length > 0));
  return (
    <div className="space-y-4">
      <BalanceChart cal={cal} thresholdCents={thresholdCents} selectedDay={selectedDay} onSelectDay={onSelectDay} />
      <section className={`${GLASS_CARD} p-4`} aria-label="Agenda de pagamentos">
        {agenda.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-secondary">Nada a pagar neste período.</p>
        ) : (
          <ol className="space-y-4">
            {agenda.map((d) => (
              <li key={d.date} id={`dia-${d.date}`} className={selectedDay === d.date ? "rounded-xl ring-2 ring-brand-500 ring-offset-4 ring-offset-transparent" : ""}>
                <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_150px_170px] items-baseline gap-3 text-sm">
                  <span className={`font-semibold ${d.isToday ? "text-brand-600" : "text-navy-900"}`}>{d.isToday ? "Hoje · " : ""}{longDay(d.date)}</span>
                  <span className="text-right tabular-nums text-ink-secondary">{d.totalCents ? `− ${eur(d.totalCents)}` : ""}</span>
                  <span className={`text-right tabular-nums ${d.belowThreshold ? "fv2-low font-semibold" : "text-ink"}`}>{d.balanceCents === null ? "" : `fica ${eur(d.balanceCents)}`}</span>
                </div>
                {d.due.length > 0 && <ItemRows items={d.due} selection={selection} onOpen={onOpen} />}
                {showPaid && d.paid.length > 0 && <div className="mt-1.5 opacity-70"><ItemRows items={d.paid} selection={selection} onOpen={onOpen} selectable={false} /></div>}
                {d.due.length > 1 && (
                  <button type="button" className="mt-1.5 text-xs font-semibold text-brand-600 hover:underline" onClick={() => onPayDay(d.due)}>Pagar os {d.due.length} deste dia</button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** Linha do saldo previsto + barras das saídas; clicar num dia leva à agenda. SVG simples, sem dependências. */
function BalanceChart({ cal, thresholdCents, selectedDay, onSelectDay }: { cal: PaymentCalendar; thresholdCents: number; selectedDay: string | null; onSelectDay: (d: string) => void }) {
  const days = cal.days.filter((d) => d.inScope);
  const W = 1000;
  const H = 220;
  const PAD = { l: 8, r: 8, t: 16, b: 28 };
  const step = (W - PAD.l - PAD.r) / days.length;
  const balances = days.map((d) => d.balanceCents).filter((b): b is number => b !== null);
  const hi = Math.max(thresholdCents, ...balances, 1);
  const lo = Math.min(thresholdCents, 0, ...balances);
  const y = (v: number) => PAD.t + ((hi - v) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const maxOut = Math.max(1, ...days.map((d) => d.totalCents));
  const barH = (v: number) => (v / maxOut) * (H - PAD.t - PAD.b) * 0.45;
  const pts = days.map((d, k) => (d.balanceCents === null ? null : `${PAD.l + step * (k + 0.5)},${y(d.balanceCents)}`)).filter(Boolean);
  const go = (date: string) => {
    onSelectDay(date);
    document.getElementById(`dia-${date}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  return (
    <section className={`${GLASS_CARD} p-4`} aria-label="Saldo previsto">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-ink-secondary">
        <span className="font-semibold text-navy-900">Saldo previsto</span>
        <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 bg-brand-600" /> saldo ao fim do dia</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-2 rounded-sm bg-navy-900/25" /> saídas do dia</span>
        <span className="inline-flex items-center gap-1"><span className="h-0 w-4 border-t-2 border-dashed border-red-500" /> limite {eur(thresholdCents)}</span>
      </div>
      {balances.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-secondary">Sem saldo previsto neste período (já passou, ou não há extratos importados).</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-56 w-full" role="img" aria-label="Gráfico do saldo previsto por dia">
          {days.map((d, k) => (
            <g key={d.date} onClick={() => go(d.date)} className="cursor-pointer">
              <rect x={PAD.l + step * k} y={PAD.t} width={step} height={H - PAD.t - PAD.b} fill={selectedDay === d.date ? "rgb(var(--brand-600) / 0.08)" : "transparent"} />
              {d.totalCents > 0 && <rect x={PAD.l + step * k + step * 0.2} y={H - PAD.b - barH(d.totalCents)} width={step * 0.6} height={barH(d.totalCents)} rx={2} fill="rgb(var(--navy-900) / 0.22)"><title>{`${dayNum(d.date)}: − ${shortEur(d.totalCents)}`}</title></rect>}
              {(k === 0 || dayNum(d.date) % 5 === 0 || d.isToday) && (
                <text x={PAD.l + step * (k + 0.5)} y={H - 8} textAnchor="middle" fontSize="11" fill={d.isToday ? "rgb(var(--brand-600))" : "rgb(var(--text-muted))"}>{d.isToday ? "hoje" : dayNum(d.date)}</text>
              )}
            </g>
          ))}
          <text x={PAD.l} y={y(hi) - 4} fontSize="11" fill="rgb(var(--text-muted))">{shortEur(hi)}</text>
          {lo < Math.min(0, thresholdCents) && <text x={PAD.l} y={y(lo) - 4} fontSize="11" fill="#dc2626">{shortEur(lo)}</text>}
          <line x1={PAD.l} x2={W - PAD.r} y1={y(thresholdCents)} y2={y(thresholdCents)} stroke="#ef4444" strokeDasharray="6 5" strokeWidth={1.5} />
          {pts.length > 1 && <polyline points={pts.join(" ")} fill="none" stroke="rgb(var(--brand-600))" strokeWidth={2.5} strokeLinejoin="round" />}
          {days.map((d, k) =>
            d.balanceCents === null ? null : (
              <circle key={d.date} cx={PAD.l + step * (k + 0.5)} cy={y(d.balanceCents)} r={d.belowThreshold ? 4 : 2.5} fill={d.belowThreshold ? "#dc2626" : "rgb(var(--brand-600))"}>
                <title>{`${dayNum(d.date)}: saldo ${shortEur(d.balanceCents)}`}</title>
              </circle>
            ),
          )}
        </svg>
      )}
    </section>
  );
}
