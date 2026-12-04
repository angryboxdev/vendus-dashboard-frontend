import { Moon, Sparkles, Sun } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useSearchParams } from "react-router-dom";
import { FinanceV2Provider, switchDataMode, useFinanceV2Module } from "../../finance-v2.module.tsx";
import logo from "./assets/mezza-logo.png";
import "./finance-v2-themes.css";
import { DEFAULT_THEME, THEMES, type FinanceTheme } from "./glass.ts";
import { PeriodProvider } from "./period-context.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { INVOICES_PATH, SETTINGS_PATH } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

const THEME_KEY = "finance-v2.theme";
const THEME_ICONS = { sun: Sun, moon: Moon, sparkles: Sparkles } as const;

const isTheme = (t: string | null): t is FinanceTheme => THEMES.some((x) => x.key === t);

function storeTheme(theme: FinanceTheme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* sem armazenamento */
  }
}

/** Link `?tema=` (para partilhar uma vista) > escolha guardada > tema principal. */
function initialTheme(fromUrl: string | null): FinanceTheme {
  if (isTheme(fromUrl)) {
    storeTheme(fromUrl);
    return fromUrl;
  }
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (isTheme(stored)) return stored;
  } catch {
    /* sem armazenamento */
  }
  return DEFAULT_THEME;
}

/**
 * Moldura do protótipo: módulo + período comum + barra de leitura + TEMA. O tema principal é o
 * claro; os secundários (escuro, cores da marca) escolhem-se por ícone — os nomes internos nunca
 * aparecem. A escolha fica guardada neste browser. No produto final a barra de leitura sobe para a
 * moldura da app.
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
  const [params, setParams] = useSearchParams();
  const [theme, setTheme] = useState<FinanceTheme>(() => initialTheme(params.get("tema")));
  const chooseTheme = (next: FinanceTheme) => {
    setTheme(next);
    storeTheme(next);
    if (params.has("tema")) {
      const rest = new URLSearchParams(params);
      rest.delete("tema");
      setParams(rest, { replace: true });
    }
  };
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
        <div className="flex items-center gap-0.5 rounded-full bg-navy-900/5 p-1" role="radiogroup" aria-label="Aparência">
          {THEMES.map((t) => {
            const Icon = THEME_ICONS[t.icon];
            const active = theme === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={t.label}
                title={t.label}
                onClick={() => !active && chooseTheme(t.key)}
                className={`grid h-7 w-7 place-items-center rounded-full transition-colors ${active ? "bg-white text-brand-600 shadow-card" : "text-ink-secondary hover:text-navy-900"}`}
              >
                <Icon className="h-4 w-4" strokeWidth={2} aria-hidden />
              </button>
            );
          })}
        </div>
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
