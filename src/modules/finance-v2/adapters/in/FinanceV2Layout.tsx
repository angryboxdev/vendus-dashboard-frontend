import { NavLink, Outlet } from "react-router-dom";
import { FinanceV2Provider, switchDataMode, useFinanceV2Module } from "../../finance-v2.module.tsx";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { INVOICES_PATH, SETTINGS_PATH } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

/**
 * Moldura do protótipo: módulo + período comum + barra de leitura, presentes em todas as páginas
 * do protótipo. No produto final a barra sobe para a moldura da app (aparece em qualquer página).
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
  const { documents } = useFinanceData();
  const { dataMode } = useFinanceV2Module();
  const tab = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${isActive ? "bg-white text-navy-900 shadow-card" : "text-ink-secondary hover:text-navy-900"}`;
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-100 bg-brand-50 px-4 py-2 sm:px-6">
        <p className="text-xs text-brand-600">
          <span className="font-semibold">Protótipo do novo Financeiro</span> ·{" "}
          {dataMode === "real"
            ? "DADOS REAIS (novembro) · só leitura: confirmar, guardar e pagamentos ficam só neste browser e não são gravados."
            : "dados fictícios, nada é gravado. Experimente ficheiros com «erro», «recibo» ou «dup» no nome."}
        </p>
        <div className="flex items-center gap-1 rounded-xl bg-brand-100/60 p-1" role="radiogroup" aria-label="Dados">
          {(["fake", "real"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={dataMode === m} onClick={() => dataMode !== m && switchDataMode(m)} className={tab({ isActive: dataMode === m })}>
              {m === "fake" ? "Dados fictícios" : "Dados reais · novembro"}
            </button>
          ))}
        </div>
        <nav className="flex gap-1 rounded-xl bg-brand-100/60 p-1" aria-label="Páginas do protótipo">
          <NavLink to={INVOICES_PATH} end className={tab}>Faturas</NavLink>
          <NavLink to={SETTINGS_PATH} className={tab}>Configurações</NavLink>
        </nav>
      </div>
      <div className="flex-1">
        <Outlet />
      </div>
      <ReadingBar documents={documents} />
    </div>
  );
}
