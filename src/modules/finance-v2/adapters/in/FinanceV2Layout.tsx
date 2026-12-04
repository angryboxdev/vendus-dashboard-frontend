import { NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { FinanceV2Provider, switchDataMode, useFinanceV2Module } from "../../finance-v2.module.tsx";
import logo from "./assets/mezza-logo.png";
import "./finance-v2-themes.css";
import { THEMES, type FinanceTheme } from "./glass.ts";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { INVOICES_PATH, SETTINGS_PATH } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

const THEME_KEY = "finance-v2.theme";

function readTheme(fromUrl: string | null): FinanceTheme {
  const valid = (t: string | null): t is FinanceTheme => THEMES.some((x) => x.key === t);
  if (valid(fromUrl)) {
    try {
      sessionStorage.setItem(THEME_KEY, fromUrl);
    } catch {
      /* sem armazenamento */
    }
    return fromUrl;
  }
  try {
    const stored = sessionStorage.getItem(THEME_KEY);
    if (valid(stored)) return stored;
  } catch {
    /* sem armazenamento */
  }
  return "moderna";
}

/**
 * Moldura do protótipo: módulo + período comum + barra de leitura + TEMA (moderna | ousada |
 * criativa, escolhido por link `?tema=` e guardado na sessão). No produto final a barra de leitura
 * sobe para a moldura da app.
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
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const theme = readTheme(params.get("tema"));
  const tab = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${isActive ? "bg-white text-navy-900 shadow-card" : "text-ink-secondary hover:text-navy-900"}`;
  return (
    <div data-fv2-theme={theme} className="fv2-backdrop flex min-h-full flex-col">
      <div className="fv2-bar flex flex-wrap items-center gap-3 border-b px-4 py-2 sm:px-6">
        <img src={logo} alt="Mezza" className="fv2-logo h-8 w-auto" />
        <p className="min-w-0 flex-1 text-xs text-ink-secondary">
          <span className="font-semibold text-navy-900">Protótipo do novo Financeiro</span> ·{" "}
          {dataMode === "real"
            ? "DADOS REAIS (novembro) · só leitura: alterações ficam só neste browser."
            : "dados fictícios, nada é gravado."}
        </p>
        <nav className="flex items-center gap-1 rounded-full bg-navy-900/5 p-1" aria-label="Tema">
          {THEMES.map((t) => (
            <NavLink key={t.key} to={`${pathname}?tema=${t.key}`} title={t.hint} className={() => tab({ isActive: theme === t.key })}>
              {t.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1 rounded-full bg-navy-900/5 p-1" role="radiogroup" aria-label="Dados">
          {(["fake", "real"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={dataMode === m} onClick={() => dataMode !== m && switchDataMode(m)} className={tab({ isActive: dataMode === m })}>
              {m === "fake" ? "Fictícios" : "Reais · nov."}
            </button>
          ))}
        </div>
        <nav className="flex gap-1 rounded-full bg-navy-900/5 p-1" aria-label="Páginas do protótipo">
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
