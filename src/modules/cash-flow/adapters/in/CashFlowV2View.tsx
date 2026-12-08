import { Link } from "react-router-dom";
import { AlertBanner, EmptyState, Skeleton } from "../../../../components/ui/index.ts";
import { GlassSegmented } from "../../../finance-v2/adapters/in/GlassSegmented.tsx";
import { balancesView, flowsView, type CashFlowMode, type FlowsView } from "../../domain/services/cash-flow-flows.ts";
import { BalancesCard, BreakdownCard, BridgeCard, DayByDayCard, Kpi } from "./cash-flow-v2-cards.tsx";
import { euros, kindLabel, signed } from "./cash-flow-format.ts";
import { CashFlowView } from "./CashFlowView.tsx";
import { StatementCoverageNotice } from "./StatementCoverageNotice.tsx";
import { useCashFlow } from "./use-cash-flow.ts";
import { useCashFlowMode } from "./use-cash-flow-mode.ts";
import { useCashFlowToClassify } from "./use-cash-flow-to-classify.ts";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const LEGACY_PATH = "/dre/fluxo-caixa?anterior=1";

function ModeExplainer({ mode, view }: { mode: CashFlowMode; view: FlowsView }) {
  if (mode === "real") {
    return (
      <p className="text-xs text-ink-secondary">
        <span className="font-medium text-navy-900">Real:</span> tudo o que entrou e saiu dos bancos — operação, investimento, sócios, empréstimos e o que está por classificar.
        Só as passagens e as transferências entre contas próprias ficam de fora.
      </p>
    );
  }
  const { inflowCents, outflowCents, unclassifiedCount } = view.leftOut;
  return (
    <p className="text-xs text-ink-secondary">
      <span className="font-medium text-navy-900">Operacional:</span> só o dinheiro gerado pelo restaurante.
      {inflowCents + outflowCents > 0 && (
        <>
          {" "}Ficam de fora {euros(inflowCents)} de entradas e {euros(outflowCents)} de saídas (investimento, sócios, empréstimos
          {unclassifiedCount > 0 && <> e {unclassifiedCount} {unclassifiedCount === 1 ? "movimento" : "movimentos"} por classificar</>}).
        </>
      )}
    </p>
  );
}

/**
 * Fluxo de caixa no novo desenho (V2, 2026-12-08 — variante A «Painel»): «Operacional | Real», indicadores,
 * dia a dia, saldo nos bancos, de onde veio / para onde foi e a ponte do operacional ao real, com as
 * passagens prováveis para confirmar. Sem `flows` (servidor antigo) mostra a página anterior.
 */
export function CashFlowV2View({ year, month }: { year: number; month: number }) {
  const { report, loading, error, future } = useCashFlow(year, month);
  const [mode, setMode] = useCashFlowMode();
  const toClassify = useCashFlowToClassify(year, month, !!report?.flows);

  if (report && !report.flows) return <CashFlowView year={year} month={month} />;

  const view = report?.flows ? flowsView(report.flows, mode, kindLabel) : null;
  const partial = report?.period.isCurrentMonth ? ` (até ${report.period.to.slice(8, 10)}/${report.period.to.slice(5, 7)})` : "";

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-navy-900">Fluxo de caixa</h1>
          <p className="text-sm text-ink-secondary">O dinheiro que entrou e saiu dos bancos em {MONTHS[month - 1]} de {year}{partial}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to={LEGACY_PATH} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Página anterior</Link>
          <GlassSegmented<CashFlowMode>
            label="Fluxo de caixa"
            value={mode}
            onChange={setMode}
            items={[{ key: "operational", label: "Operacional" }, { key: "real", label: "Real" }]}
          />
        </div>
      </header>

      {future ? (
        <EmptyState title="Este mês ainda não começou" description="Escolha um mês até ao atual." />
      ) : error ? (
        <AlertBanner tone="danger" title="Não foi possível carregar o fluxo de caixa">{error}</AlertBanner>
      ) : loading || !report || !view ? (
        <div className="grid gap-5 lg:grid-cols-3" aria-busy="true">
          <Skeleton className="h-28 lg:col-span-3" />
          <Skeleton className="h-80 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <>
          <StatementCoverageNotice summary={report.coverage?.current} year={year} month={month} />
          <ModeExplainer mode={mode} view={view} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Entradas" value={euros(view.inflowCents)} />
            <Kpi label="Saídas" value={euros(view.outflowCents)} />
            <Kpi
              label={mode === "operational" ? "Gerado pela operação" : "Resultado real"}
              value={signed(view.netCents)}
              valueTone={view.netCents >= 0 ? "pos" : "neg"}
              sub={view.marginPct !== null ? `${view.marginPct}% das entradas` : undefined}
            />
            {mode === "operational" ? (
              <Kpi label="Resultado real" value={signed(view.realNetCents)} sub="com investimento, financiamento e por classificar" />
            ) : (
              <Kpi label="Gerado pela operação" value={signed(view.operatingNetCents)} sub="só o restaurante" />
            )}
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <DayByDayCard days={view.days} />
            <BalancesCard view={balancesView(report.flows!.balances)} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <BreakdownCard title="De onde veio" rows={view.ins} totalCents={view.inflowCents} direction="in" mode={mode} />
            <BreakdownCard title="Para onde foi" rows={view.outs} totalCents={view.outflowCents} direction="out" mode={mode} />
          </div>
          <BridgeCard
            view={view}
            mode={mode}
            toClassify={toClassify.data}
            candidateCount={report.flows!.passThrough.candidateCount}
            confirmedCents={report.flows!.passThrough.confirmedCents}
            onConfirm={toClassify.confirm}
            confirming={toClassify.confirming}
            confirmError={toClassify.error}
          />
        </>
      )}
    </div>
  );
}
