import { useState } from "react";
import { Button, PageShell, StatusBadge } from "../../../../components/ui/index.ts";
import { stampCents, type Installment, type LoanDetail } from "../../domain/entities/loan.ts";
import { dmy, eur, monthLabel } from "./format.ts";
import { useLoan } from "./use-loans.ts";

/** Cartão de vidro do Financeiro V2 (classe dos temas da moldura). */
const CARD = "fv2-card";
// Cores das partes da prestação (tokens do Design System; capital escuro, encargos em cobre).
const C_CAPITAL = "rgb(var(--navy-800))";
const C_CAPITAL_PAID = "#059669";
const C_INTEREST = "rgb(var(--brand-500))";
const C_FEES = "rgb(var(--brand-100))";
const C_STAMP = "#FBBF24";

const PLAN_ROW = { gridTemplateColumns: "56px 108px 120px 110px 110px 100px 100px 120px 130px minmax(0,1fr)" };

/**
 * Um empréstimo, aberto a partir das Recorrências (a prestação é uma recorrência): variante A do protótipo —
 * 4 cartões + plano mês a mês, com o gráfico das prestações oculto por omissão. Os números vêm do backend:
 * plano calculado e confrontado com o extrato.
 */
export function LoanDetailScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { detail, error } = useLoan(id);
  return (
    <PageShell
      title={detail?.name ?? "Empréstimo"}
      description={detail ? [detail.bankName, detail.product, detail.reference].filter(Boolean).join(" · ") : "A carregar…"}
      actions={
        <Button variant="secondary" onClick={onBack}>
          ‹ Recorrências
        </Button>
      }
    >
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {detail ? <LoanPanel loan={detail} /> : !error && <p className="text-sm text-ink-secondary">A carregar…</p>}
      </div>
    </PageShell>
  );
}

function LoanPanel({ loan }: { loan: LoanDetail }) {
  const s = loan.summary;
  const [chart, setChart] = useState(false);
  const [all, setAll] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const rows = all ? loan.installments : loan.installments.slice(0, 13);
  const max = Math.max(...loan.installments.map((i) => i.totalCents), 1);
  const pick = (n: number) => {
    setSel(n);
    if (n > 13) setAll(true);
    setTimeout(() => document.getElementById(`prestacao-${n}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 50);
  };
  const inGrace = s.next?.phase === "grace";
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo do empréstimo">
        <Kpi title="Dívida em falta" value={eur(s.debtCents)} note={`de ${eur(loan.terms.principalCents)}${inGrace ? " · ainda em carência" : ""}`} />
        <Kpi title="Próxima prestação" value={s.next ? eur(s.next.totalCents) : "—"} note={s.next ? `${dmy(s.next.dueDate)}${s.next.capitalCents === 0 ? " · só juros e encargos" : ""}` : "sem prestações por pagar"} />
        <Kpi title="1.ª com capital" value={s.firstCapital ? eur(s.firstCapital.totalCents) : "—"} note={s.firstCapital ? `${dmy(s.firstCapital.dueDate)} · capital ${eur(s.firstCapital.capitalCents)}` : ""} />
        <Kpi
          title={`Juros e encargos ${new Date().getFullYear()}`}
          value={eur(s.yearCostsCents)}
          note={s.yearOpeningChargesCents > 0 ? `inclui ${eur(s.yearOpeningChargesCents)} da contratação` : ""}
        />
      </div>

      {chart && (
        <section className={`${CARD} p-5`} aria-label="Gráfico das prestações">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base font-semibold text-navy-900">Prestações</p>
            <Legend />
            <span className="ml-auto text-xs text-ink-secondary">Cada coluna é um mês; a altura é a prestação. Clique num mês para o ver no plano.</span>
          </div>
          <div className="mt-4 flex h-44 items-end" style={{ gap: 3 }}>
            {loan.installments.map((p) => {
              const h = (v: number) => `${(v / max) * 100}%`;
              const paid = p.state === "matched";
              return (
                <button key={p.n} type="button" title={`${monthLabel(p.dueDate)} · ${eur(p.totalCents)}`} aria-label={`Prestação ${p.n}, ${monthLabel(p.dueDate)}`} onClick={() => pick(p.n)} className={`flex h-full flex-1 flex-col justify-end ${sel === p.n ? "outline outline-2 outline-offset-2 outline-navy-900" : ""}`}>
                  <span style={{ height: h(stampCents(p)), background: C_STAMP }} />
                  <span style={{ height: h(p.feesCents), background: C_FEES }} />
                  <span style={{ height: h(p.interestCents), background: C_INTEREST, opacity: paid ? 1 : 0.75 }} />
                  <span style={{ height: h(p.capitalCents), background: paid ? C_CAPITAL_PAID : C_CAPITAL, opacity: 0.85 }} />
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-ink-muted">
            <span>{monthLabel(loan.installments[0]!.dueDate)}</span>
            <span>{monthLabel(loan.installments[loan.installments.length - 1]!.dueDate)}</span>
          </div>
        </section>
      )}

      <section className={`${CARD} overflow-hidden`} aria-label="Plano mês a mês">
        <div className="flex flex-wrap items-center gap-3 border-b border-line-subtle px-4 py-3">
          <p className="text-base font-semibold text-navy-900">Plano mês a mês</p>
          <Legend />
          <button
            type="button"
            onClick={() => setChart(!chart)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${chart ? "border-navy-900 bg-navy-900 text-white" : "border-line-subtle text-navy-900 hover:bg-surface-soft"}`}
          >
            {chart ? "Ocultar gráfico" : "Ver gráfico"}
          </button>
          <span className="ml-auto text-xs text-ink-secondary">
            Desembolso {dmy(loan.terms.contractDate)}: {eur(loan.terms.principalCents)} de dívida · creditado {eur(loan.opening.netDisbursedCents)} · {eur(loan.opening.totalCents)} de encargos
          </span>
        </div>
        <div className="overflow-x-auto">
          <div style={{ minWidth: 1080 }}>
            <div className="grid border-b border-line-subtle text-xs font-medium text-ink-secondary" style={PLAN_ROW}>
              {["N.º", "Vencimento", "Capital", "Juros", "Comissões", "Selo", "", "Prestação", "Dívida após", "Extrato"].map((h, i) => (
                <span key={i} className={`px-3 py-2 ${i >= 2 && i <= 8 ? "text-right" : ""}`}>{h}</span>
              ))}
            </div>
            {rows.map((p) => (
              <PlanRow key={p.n} p={p} max={s.firstCapital?.totalCents ?? max} selected={sel === p.n} onSelect={() => setSel(p.n)} />
            ))}
          </div>
        </div>
        <button type="button" onClick={() => setAll(!all)} className="w-full px-4 py-3 text-center text-sm font-medium text-brand-600 hover:bg-surface-soft/50">
          {all ? "Mostrar só os próximos meses" : `Ver as ${loan.installments.length} prestações`}
        </button>
      </section>
    </>
  );
}

function PlanRow({ p, max, selected, onSelect }: { p: Installment; max: number; selected: boolean; onSelect: () => void }) {
  // Com débito no extrato mostra-se a repartição real; sem débito, o previsto do plano.
  const v = p.split ? { capital: p.split.capitalCents, interest: p.split.interestCents, fees: p.split.feesCents, stamp: p.split.stampCents, total: p.debit!.amountCents } : { capital: p.capitalCents, interest: p.interestCents, fees: p.feesCents, stamp: stampCents(p), total: p.totalCents };
  const w = (x: number) => `${(x / max) * 100}%`;
  return (
    <div
      id={`prestacao-${p.n}`}
      onClick={onSelect}
      className={`grid cursor-pointer items-center divide-x divide-line-subtle/70 border-b border-line-subtle text-sm tabular-nums transition-colors ${selected ? "bg-brand-50" : ""} ${p.debit ? "" : "text-ink-secondary"}`}
      style={PLAN_ROW}
    >
      <span className="px-3 py-2 text-ink-muted">{p.n}</span>
      <span className="px-3 py-2">{dmy(p.debit?.date ?? p.dueDate)}</span>
      <span className="px-3 py-2 text-right">{v.capital ? eur(v.capital) : <span className="text-ink-muted">—</span>}</span>
      <span className="px-3 py-2 text-right">{eur(v.interest)}</span>
      <span className="px-3 py-2 text-right">{eur(v.fees)}</span>
      <span className="px-3 py-2 text-right">{eur(v.stamp)}</span>
      <span className="px-3 py-2">
        <span className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-soft">
          <span style={{ width: w(v.capital), background: C_CAPITAL }} />
          <span style={{ width: w(v.interest), background: C_INTEREST }} />
          <span style={{ width: w(v.fees), background: C_FEES }} />
          <span style={{ width: w(v.stamp), background: C_STAMP }} />
        </span>
      </span>
      <span className="px-3 py-2 text-right font-semibold text-navy-900">{eur(v.total)}</span>
      <span className="px-3 py-2 text-right">{eur(p.debtAfterCents)}</span>
      <span className="px-3 py-2"><StateBadge p={p} /></span>
    </div>
  );
}

function StateBadge({ p }: { p: Installment }) {
  if (p.state === "matched") return <StatusBadge tone="success">{p.split && p.split.diffCents !== 0 ? `Pago · ${p.split.diffCents > 0 ? "+" : ""}${eur(p.split.diffCents)}` : "Bate ao cêntimo"}</StatusBadge>;
  if (p.state === "diff") return <StatusBadge tone="warning">Diferença {eur(p.split?.diffCents ?? 0)}</StatusBadge>;
  if (p.state === "late") return <StatusBadge tone="danger">Sem débito no extrato</StatusBadge>;
  return <span className="text-xs text-ink-muted">Previsto</span>;
}

function Kpi({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <section className={`${CARD} p-4`}>
      <p className="text-xs text-ink-secondary">{title}</p>
      <p className="text-xl font-semibold tabular-nums text-navy-900">{value}</p>
      <p className="text-xs text-ink-muted">{note}</p>
    </section>
  );
}

function Legend() {
  return (
    <span className="flex flex-wrap gap-3 text-[11px] text-ink-secondary">
      {[[C_CAPITAL, "Capital (fora da DRE)"], [C_INTEREST, "Juros"], [C_FEES, "Comissões"], [C_STAMP, "Imposto do selo"]].map(([c, l]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: c }} />
          {l}
        </span>
      ))}
    </span>
  );
}
