import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CashActivity, CashFlowToClassify, PassThroughCandidate } from "../../domain/entities/cash-flow.ts";
import { ACTIVITY_LABELS, daysBetween, type BalancesView, type CashFlowMode, type FlowDay, type FlowRow, type FlowsView } from "../../domain/services/cash-flow-flows.ts";
import { CHART_COLORS, euros, signed } from "./cash-flow-format.ts";

/**
 * Cartões do Fluxo de caixa no novo desenho (variante A «Painel», escolhida a 2026-12-08).
 * Cores do gráfico por estado (verde entra, vermelho sai) e o cobre da marca para o acumulado.
 */

const ACCUMULATED = "#C9643A";
/** Ponto de cor de cada atividade (legenda das linhas e da ponte). */
const ACTIVITY_DOT: Record<CashActivity, string> = {
  operating: "#C9643A",
  investing: "#3B4A7A",
  financing: "#0EA5E9",
  unclassified: "#F59E0B",
};
const BANKS_PATH = "/financial/bank-statements";

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const tone = (cents: number) => (cents >= 0 ? "text-emerald-700" : "text-rose-600");

export function Card({ title, aside, children, className = "", label }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string; label?: string }) {
  return (
    <section className={`fv2-card p-5 ${className}`} aria-label={label ?? title}>
      {(title || aside) && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          {title && <h2 className="text-sm font-semibold text-navy-900">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, valueTone }: { label: string; value: string; sub?: ReactNode; valueTone?: "pos" | "neg" }) {
  return (
    <section className="fv2-card p-4" aria-label={label}>
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${valueTone === "pos" ? "text-emerald-700" : valueTone === "neg" ? "text-rose-600" : "text-navy-900"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-secondary">{sub}</p>}
    </section>
  );
}

/** Entradas e saídas de cada dia (barras) e o resultado acumulado do mês (linha). */
export function DayByDayCard({ days }: { days: FlowDay[] }) {
  const data = days.map((d) => ({ day: d.day, inflow: d.inflowCents / 100, outflow: -d.outflowCents / 100, accumulated: d.accumulatedCents / 100 }));
  const names: Record<string, string> = { inflow: "Entradas", outflow: "Saídas", accumulated: "Acumulado" };
  return (
    <Card title="Dia a dia" className="lg:col-span-2">
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={-10}>
            <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} />
            <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6B7280" }} interval={2} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6B7280" }} width={40} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)))} />
            <ReferenceLine y={0} stroke={CHART_COLORS.axis} strokeOpacity={0.25} />
            <Tooltip
              formatter={(v: number, n: string) => [n === "accumulated" ? signed(Math.round(v * 100)) : euros(Math.round(Math.abs(v) * 100)), names[n] ?? n]}
              labelFormatter={(d) => `Dia ${d}`}
            />
            <Bar dataKey="inflow" fill={CHART_COLORS.inflow} radius={[4, 4, 0, 0]} barSize={10} />
            <Bar dataKey="outflow" fill={CHART_COLORS.outflow} radius={[0, 0, 4, 4]} barSize={10} />
            <Line dataKey="accumulated" type="monotone" stroke={ACCUMULATED} strokeWidth={2.5} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-ink-secondary">
        <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: CHART_COLORS.inflow }} />Entradas do dia</span>
        <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: CHART_COLORS.outflow }} />Saídas do dia</span>
        <span className="flex items-center gap-1.5"><i className="h-0.5 w-3" style={{ background: ACCUMULATED }} />Resultado acumulado</span>
      </div>
    </Card>
  );
}

export function BalancesCard({ view }: { view: BalancesView }) {
  return (
    <Card title="Saldo nos bancos">
      {view.accounts.length === 0 ? (
        <p className="text-sm text-ink-secondary">Sem contas à ordem com extratos.</p>
      ) : (
        <>
          <p className="text-2xl font-semibold tabular-nums text-navy-900">{view.closingCents === null ? "—" : euros(view.closingCents)}</p>
          <p className="text-xs text-ink-secondary">
            no fim do período{view.changeCents !== null && <> · <span className={tone(view.changeCents)}>{signed(view.changeCents)}</span> desde o início</>}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {view.accounts.map((a) => (
              <li key={a.accountId} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-ink-secondary">{a.name}</span>
                <span className="shrink-0 tabular-nums text-navy-900">{a.closingCents === null ? "sem saldo" : euros(a.closingCents)}</span>
              </li>
            ))}
          </ul>
          {view.missing > 0 && <p className="mt-2 text-[11px] text-ink-muted">Contas «sem saldo»: o extrato importado não traz o saldo — não entram no total.</p>}
        </>
      )}
    </Card>
  );
}

const VISIBLE_ROWS = 6;

/** «De onde veio» / «Para onde foi»: cada linha com a sua parte do total. */
export function BreakdownCard({ title, rows, totalCents, direction, mode }: { title: string; rows: FlowRow[]; totalCents: number; direction: "in" | "out"; mode: CashFlowMode }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, VISIBLE_ROWS);
  const share = (c: number) => (totalCents > 0 ? Math.max(0, (c / totalCents) * 100) : 0);
  return (
    <Card title={title} aside={<span className={`text-sm font-semibold tabular-nums ${direction === "in" ? "text-emerald-700" : "text-rose-600"}`}>{euros(totalCents)}</span>}>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-secondary">{direction === "in" ? "Sem entradas" : "Sem saídas"} neste período.</p>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-navy-900">
                  {mode === "real" && <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: ACTIVITY_DOT[r.activity] }} title={ACTIVITY_LABELS[r.activity]} />}
                  <span className="truncate">{r.label}</span>
                </span>
                <span className="shrink-0 tabular-nums text-navy-900">
                  {euros(r.amountCents)} <span className="text-xs text-ink-secondary">{Math.round(share(r.amountCents))}%</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-navy-900/5">
                <div className="h-full rounded-full" style={{ width: `${share(r.amountCents)}%`, background: direction === "in" ? "#10B981B3" : "#F43F5E99" }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > VISIBLE_ROWS && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 text-xs font-medium text-brand-600 hover:underline">
          {all ? "Ver menos" : `Ver mais ${rows.length - VISIBLE_ROWS}`}
        </button>
      )}
    </Card>
  );
}

const ROW = { gridTemplateColumns: "150px minmax(0,1fr) 120px" };

/** Do operacional ao real: o resultado de cada atividade e, por baixo, o que falta classificar. */
export function BridgeCard({
  view,
  mode,
  toClassify,
  candidateCount,
  confirmedCents,
  onConfirm,
  confirming,
  confirmError,
}: {
  view: FlowsView;
  mode: CashFlowMode;
  toClassify: CashFlowToClassify | null;
  candidateCount: number;
  confirmedCents: number;
  onConfirm: (c: PassThroughCandidate) => void;
  confirming: string | null;
  confirmError: string | null;
}) {
  const max = Math.max(...view.bridge.map((b) => Math.abs(b.netCents)), Math.abs(view.realNetCents), 1);
  const inPair = new Set(toClassify?.passThroughCandidates.flatMap((c) => [c.creditId, c.debitId]) ?? []);
  const biggest = (toClassify?.unclassified ?? []).filter((u) => !inPair.has(u.id)).slice(0, 4);
  const unclassifiedCount = view.leftOut.unclassifiedCount;
  return (
    <Card title="Do operacional ao real">
      <p className="-mt-2 mb-4 text-xs text-ink-secondary">O que a operação gerou e o que mudou o dinheiro nos bancos.</p>
      <div className="space-y-1.5">
        {view.bridge.map((b) => (
          <div key={b.activity} style={ROW} className={`grid items-center gap-3 rounded-xl px-2 py-1.5 ${mode === "operational" && b.activity === "operating" ? "bg-brand-50" : ""}`}>
            <span className="flex items-center gap-2 text-sm text-navy-900"><i className="h-2 w-2 rounded-full" style={{ background: ACTIVITY_DOT[b.activity] }} />{ACTIVITY_LABELS[b.activity]}</span>
            <span className="relative h-3" aria-hidden="true">
              <span className="absolute inset-y-0 w-px bg-navy-900/15" style={{ left: "50%" }} />
              <span
                className="absolute inset-y-0 rounded-full"
                style={{ ...(b.netCents >= 0 ? { left: "50%", background: "#10B981B3" } : { right: "50%", background: "#F43F5E99" }), width: `${(Math.abs(b.netCents) / max) * 50}%` }}
              />
            </span>
            <span className={`text-right text-sm tabular-nums ${tone(b.netCents)}`}>{signed(b.netCents)}</span>
          </div>
        ))}
        <div style={ROW} className={`grid items-center gap-3 border-t border-line-subtle px-2 pt-2 ${mode === "real" ? "rounded-xl bg-brand-50 py-1.5" : ""}`}>
          <span className="text-sm font-semibold text-navy-900">Resultado real</span>
          <span />
          <span className={`text-right text-sm font-semibold tabular-nums ${tone(view.realNetCents)}`}>{signed(view.realNetCents)}</span>
        </div>
      </div>
      {confirmedCents > 0 && (
        <p className="mt-3 text-xs text-ink-secondary">Passagens confirmadas (não contam em nenhum dos modos): {euros(confirmedCents)} a entrar e a sair.</p>
      )}

      {toClassify ? (
        (toClassify.passThroughCandidates.length > 0 || biggest.length > 0) && (
          <div className="mt-4 space-y-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            {toClassify.passThroughCandidates.map((c) => (
              <div key={`${c.creditId}:${c.debitId}`} className="space-y-1">
                <p>
                  Entrou <b>{euros(c.amountCents)}</b> a {dm(c.creditDate)} e saiu o mesmo valor a {dm(c.debitDate)}
                  {` (${daysBetween(c.creditDate, c.debitDate)} ${daysBetween(c.creditDate, c.debitDate) === 1 ? "dia" : "dias"})`}: parece uma <b>passagem</b> — dinheiro que só atravessou a conta.
                </p>
                <p className="truncate text-amber-800">{c.creditLabel} → {c.debitLabel}</p>
                <button
                  type="button"
                  disabled={confirming !== null}
                  onClick={() => onConfirm(c)}
                  className="rounded-full bg-amber-900 px-3 py-1 font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  {confirming === c.creditId ? "A confirmar…" : "Confirmar passagem"}
                </button>
              </div>
            ))}
            {confirmError && <p role="alert" className="font-medium text-rose-700">{confirmError}</p>}
            {biggest.length > 0 && (
              <div>
                <p className="font-semibold">Por classificar — maiores</p>
                <ul className="mt-1 space-y-0.5">
                  {biggest.map((u) => (
                    <li key={u.id} className="flex justify-between gap-3">
                      <span className="truncate">{dm(u.date)} · {u.label}</span>
                      <span className="shrink-0 tabular-nums">{u.direction === "in" ? "+" : "−"}{euros(u.amountCents)}</span>
                    </li>
                  ))}
                </ul>
                <Link to={BANKS_PATH} className="mt-2 inline-block font-semibold underline">Classificar na Conciliação bancária</Link>
              </div>
            )}
          </div>
        )
      ) : (
        (unclassifiedCount > 0 || candidateCount > 0) && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            {unclassifiedCount > 0 && <>{unclassifiedCount} {unclassifiedCount === 1 ? "movimento" : "movimentos"} por classificar. </>}
            {candidateCount > 0 && <>{candidateCount === 1 ? "Há 1 passagem provável" : `Há ${candidateCount} passagens prováveis`}. </>}
            Quem tem acesso aos Bancos pode classificá-los.
          </p>
        )
      )}
    </Card>
  );
}
