import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { DOW, dmyIso } from "./paths.ts";

/**
 * Peças da Conciliação bancária no novo desenho (protótipo A escolhido a 2026-12-06): a mesma estrutura
 * de sempre — bancos → contas → meses → movimentos — com o aspeto das Faturas e Recorrências.
 */
export function Page({ title, subtitle, crumbs, actions, children }: { title: string; subtitle?: ReactNode; crumbs?: Array<{ label: string; to?: string }>; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-8">
      {crumbs && (
        <nav aria-label="Localização" className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-secondary">
          {crumbs.map((c, i) => (
            <span key={`${c.label}-${i}`} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-ink-muted">›</span>}
              {c.to ? <Link to={c.to} className="hover:text-navy-900 hover:underline">{c.label}</Link> : <span className="font-medium text-navy-900">{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-navy-900">{title}</h1>
          {subtitle && <p className="text-sm text-ink-secondary">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

/** Barra de conciliação (verde a 100 %, cobre abaixo); «—» sem nada para conciliar. */
export function ReconBar({ pct, className = "w-24" }: { pct: number | null; className?: string }) {
  if (pct === null) return <span className="text-xs text-ink-muted">—</span>;
  return (
    <span className="flex items-center gap-2">
      <span className={`h-1.5 overflow-hidden rounded-full bg-surface-soft ${className}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className={`block h-full rounded-full ${pct === 100 ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs tabular-nums text-ink-secondary">{pct} %</span>
    </span>
  );
}

/** Dia em destaque e o dia da semana pequeno por baixo (como nas Faturas). */
export function DayCell({ date }: { date: string }) {
  return (
    <span className="py-2 text-center" title={dmyIso(date)}>
      <span className="block text-base font-semibold leading-5 tabular-nums text-navy-900">{+date.slice(8, 10)}</span>
      <span className="block text-[11px] leading-4 text-ink-muted">{DOW[new Date(`${date.slice(0, 10)}T12:00:00Z`).getUTCDay()]}</span>
    </span>
  );
}

/** Confiança em três pontos: segura (≥90 %), provável, fraca — «repetir classificação» não tem. */
export function Confidence({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[11px] text-ink-muted">igual a um mês anterior</span>;
  const tone = value >= 0.9 ? "bg-emerald-500" : value >= 0.75 ? "bg-amber-400" : "bg-ink-muted";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted" title={`Confiança ${Math.round(value * 100)} %`}>
      <span className="flex gap-0.5">{[0.75, 0.85, 0.9].map((t) => <span key={t} className={`h-1.5 w-1.5 rounded-full ${value >= t ? tone : "bg-line"}`} />)}</span>
      {value >= 0.9 ? "segura" : value >= 0.75 ? "provável" : "fraca"}
    </span>
  );
}
