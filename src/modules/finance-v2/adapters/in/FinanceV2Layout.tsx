import { useEffect } from "react";
import { NavLink, Outlet, useSearchParams } from "react-router-dom";
import { isAppearance, setAppearance, useAppearance } from "../../../../lib/appearance.ts";
import { FinanceV2Provider, switchDataMode, useFinanceV2Module } from "../../finance-v2.module.tsx";
import logo from "./assets/mezza-logo.png";
import "./finance-v2-themes.css";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { INVOICES_PATH, PAYABLES_PATH, SETTINGS_BASE } from "./routes.ts";
import { urgencyGroup, isOpen } from "../../domain/services/payables.ts";
import { usePayables } from "./use-payables.ts";
import { useFinanceData } from "./use-finance-data.ts";
import { DataWarnings } from "./DataWarnings.tsx";

/**
 * Moldura do protótipo: módulo + período comum + barra de leitura + aparência. A aparência
 * escolhe-se na barra lateral (Configurações → ícones) e aplica-se aqui; um link com `?tema=` abre
 * num tema concreto (e fica escolhido). No produto final a barra de leitura sobe para a moldura da app.
 */
export function FinanceV2Layout() {
  return (
    <FinanceV2Provider>
      <PeriodProvider>
        <PrototypeFrame />
      </PeriodProvider>
    </FinanceV2Provider>
  );
}

function PrototypeFrame() {
  const { documents, warnings, error } = useFinanceData();
  const { dataMode } = useFinanceV2Module();
  const payables = usePayables();
  const [params, setParams] = useSearchParams();
  const [theme] = useAppearance();
  const fromLink = params.get("tema");
  useEffect(() => {
    if (!isAppearance(fromLink)) return;
    setAppearance(fromLink);
    const rest = new URLSearchParams(params);
    rest.delete("tema");
    setParams(rest, { replace: true });
  }, [fromLink, params, setParams]);
  const overdue = (payables?.items ?? []).filter((i) => isOpen(i) && urgencyGroup(i.dueDate, payables!.today) === "overdue").length;
  const tab = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${isActive ? "bg-white text-navy-900 shadow-card" : "text-ink-secondary hover:text-navy-900"}`;
  return (
    <div data-fv2-theme={isAppearance(fromLink) ? fromLink : theme} className="fv2-backdrop flex min-h-full flex-col">
      <div className="fv2-bar flex flex-wrap items-center gap-3 border-b px-4 py-2 sm:px-6">
        <img src={logo} alt="Mezza" className="fv2-logo h-8 w-auto" />
        <p className="min-w-0 flex-1 text-xs text-ink-secondary">
          <span className="font-semibold text-navy-900">Protótipo do novo Financeiro</span> ·{" "}
          {dataMode === "real"
            ? "DADOS REAIS (novembro) · só leitura: alterações ficam só neste browser."
            : "dados fictícios, nada é gravado."}
        </p>
        <div className="flex items-center gap-1 rounded-full bg-navy-900/5 p-1" role="radiogroup" aria-label="Dados">
          {(["fake", "real"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={dataMode === m} onClick={() => dataMode !== m && switchDataMode(m)} className={tab({ isActive: dataMode === m })}>
              {m === "fake" ? "Fictícios" : "Reais · nov."}
            </button>
          ))}
        </div>
        <nav className="flex gap-1 rounded-full bg-navy-900/5 p-1" aria-label="Páginas do protótipo">
          <NavLink to={INVOICES_PATH} end className={tab}>Faturas</NavLink>
          <NavLink to={PAYABLES_PATH} className={tab}>
            A pagar
            {overdue > 0 && <span aria-label={`${overdue} em atraso`} className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{overdue}</span>}
          </NavLink>
          <NavLink to={SETTINGS_BASE} className={tab}>Configurações</NavLink>
        </nav>
      </div>
      <DataWarnings warnings={warnings} error={error} />
      <div className="flex-1">
        <Outlet />
      </div>
      <ReadingBar documents={documents} />
    </div>
  );
}
