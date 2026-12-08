import { NavLink, Outlet } from "react-router-dom";
import { PageShell } from "../../../../components/ui/index.ts";
import { GLASS_CARD } from "./glass.ts";
import { SETTINGS_ACCOUNTING_PATH, SETTINGS_BRANCH_PATH, SETTINGS_CATEGORIES_PATH, SETTINGS_PATH } from "./routes.ts";

const SECTIONS = [
  { to: SETTINGS_CATEGORIES_PATH, label: "Categorias", hint: "Categorias, subcategorias e regras" },
  { to: SETTINGS_PATH, label: "Faturas", hint: "Stock, confirmação automática, email" },
  { to: SETTINGS_ACCOUNTING_PATH, label: "Contabilidade", hint: "Periodicidade do IVA" },
  { to: SETTINGS_BRANCH_PATH, label: "Ramo e módulos", hint: "Ramo da empresa e pacotes ativos" },
];

/**
 * Configurações do financeiro (Q25). No produto final ficam nas Configurações gerais, ao lado de
 * Empresa e Estrutura, Utilizadores e permissões e Integrações.
 */
export function SettingsLayout() {
  return (
    <PageShell title="Configurações" description="Como o financeiro funciona nesta empresa.">
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Secções das configurações" className={`${GLASS_CARD} h-fit p-2`}>
          {SECTIONS.map((s) => (
            <NavLink
              key={s.to}
              to={s.to}
              className={({ isActive }) =>
                `block rounded-2xl px-3 py-2.5 transition-colors ${isActive ? "bg-white text-navy-900 shadow-card" : "text-ink-secondary hover:bg-white/50 hover:text-navy-900"}`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`block text-sm ${isActive ? "font-semibold" : "font-medium"}`}>{s.label}</span>
                  <span className="block text-xs text-ink-muted">{s.hint}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          <Outlet />
        </div>
      </div>
    </PageShell>
  );
}
