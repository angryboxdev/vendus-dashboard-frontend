import { NavLink, useLocation } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import { chunkBySubgroup, isItemActive, splitBottom } from "../../domain/services/nav-state.service.ts";
import { useSidebar } from "./use-sidebar.ts";
import type { NavGroup, NavItem, SidebarNavEntry } from "../../domain/entities/nav-item.ts";
import type { UseSidebarResult } from "./use-sidebar.ts";
import { AppIcon } from "../../../../components/ui/app-icons.tsx";
import { CollapsedSidebarBody } from "./CollapsedSidebar.tsx";
import { AppearancePicker } from "./AppearancePicker.tsx";
import { useAppearance } from "../../../../lib/appearance.ts";
import "./sidebar-skins.css";

// ── helpers ───────────────────────────────────────────────────────────────────

/** Fundo e cores vêm de `sidebar-skins.css`, conforme a aparência escolhida (escuro = a barra de sempre). */
const SIDEBAR_BG = "sb-root";

function navLinkClass({ isActive }: { isActive: boolean }) {
  return `sb-link block rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? "is-active font-semibold" : "font-medium"}`;
}

// ── icons ─────────────────────────────────────────────────────────────────────

function ChevronIcon({ open, active }: { open: boolean; active: boolean }) {
  return (
    <svg
      className={`h-4 w-4 transition-all duration-200 ${open ? "rotate-180" : ""} sb-chevron ${active ? "is-active" : ""}`}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.24a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function HamburgerIcon() {
  return (
    <svg
      className="sb-title h-5 w-5"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zm0 5A.75.75 0 012.75 9h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 9.75zm0 5a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75z"
        clipRule="evenodd"
      />
    </svg>
  );
}

// ── NavItemLink ───────────────────────────────────────────────────────────────

function NavItemLink({ item, onClick, badge = 0 }: { item: NavItem; onClick: () => void; badge?: number }) {
  const { pathname } = useLocation();
  return (
    <NavLink
      to={item.path}
      end={item.end}
      className={({ isActive }) => navLinkClass({ isActive: isActive || !!item.match?.some((p) => isItemActive(p, pathname)) })}
      onClick={onClick}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          {item.icon && <AppIcon name={item.icon} size={18} className="shrink-0 opacity-90" />}
          <span>{item.label}</span>
        </span>
        {badge > 0 && (
          <span className="rounded-full bg-[#ED5C32] px-1.5 text-[10px] font-semibold leading-4 text-white" aria-label={`${badge} por decidir`}>
            {badge}
          </span>
        )}
      </span>
    </NavLink>
  );
}

// ── NavGroupSection ───────────────────────────────────────────────────────────

function NavGroupSection({
  group,
  expanded,
  active,
  onToggle,
  onNavClick,
  badges,
  extra,
}: {
  badges: UseSidebarResult["badges"];
  /** Conteúdo depois dos itens (ex.: Aparência no fim de Configurações). */
  extra?: ReactNode;
  group: NavGroup;
  expanded: boolean;
  active: boolean;
  onToggle: () => void;
  onNavClick: () => void;
}) {
  return (
    <div className="mt-0.5">
      <button
        type="button"
        onClick={onToggle}
        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors sb-group ${active ? "is-active font-semibold" : "font-medium"}`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {group.icon && <AppIcon name={group.icon} size={18} className="shrink-0 opacity-90" />}
          <span>{group.label}</span>
        </span>
        <ChevronIcon open={expanded} active={active} />
      </button>
      {expanded && (
        <div className="mb-1 ml-4 mt-0.5 flex flex-col gap-0.5 border-l sb-rail pl-2">
          {chunkBySubgroup(group.items).map((chunk) =>
            chunk.kind === "item" ? (
              <NavItemLink key={chunk.item.path} item={chunk.item} onClick={onNavClick} badge={chunk.item.badgeKey ? badges[chunk.item.badgeKey] : 0} />
            ) : (
              <NavSubgroup key={chunk.label} label={chunk.label} items={chunk.items} onNavClick={onNavClick} badges={badges} />
            ),
          )}
          {extra}
        </div>
      )}
    </div>
  );
}

/** Subgrupo expansível (ex.: «Inventário»): aberto quando um dos seus ecrãs está ativo. */
function NavSubgroup({ label, items, onNavClick, badges }: { label: string; items: NavItem[]; onNavClick: () => void; badges: UseSidebarResult["badges"] }) {
  const { pathname } = useLocation();
  const active = items.some((i) => isItemActive(i.path, pathname));
  const [open, setOpen] = useState(active);
  const shown = open || active;
  return (
    <div>
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors sb-group ${active ? "is-active font-semibold" : "font-medium"}`}
      >
        <span>{label}</span>
        <ChevronIcon open={shown} active={active} />
      </button>
      {shown && (
        <div className="ml-3 flex flex-col gap-0.5 border-l sb-rail pl-2">
          {items.map((item) => (
            <NavItemLink key={item.path} item={item} onClick={onNavClick} badge={item.badgeKey ? badges[item.badgeKey] : 0} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── SidebarBody ───────────────────────────────────────────────────────────────

interface SidebarBodyProps {
  tree: SidebarNavEntry[];
  isGroupExpanded: (id: string) => boolean;
  isGroupActive: (id: string) => boolean;
  toggleGroup: (id: string) => void;
  userEmail: string;
  onNavClick: () => void;
  onSignOut: () => void;
  badges: UseSidebarResult["badges"];
  /** Só desktop: botão para recolher a barra. */
  onCollapse?: () => void;
}

function SidebarBody({
  tree,
  isGroupExpanded,
  isGroupActive,
  toggleGroup,
  userEmail,
  onNavClick,
  onSignOut,
  badges,
  onCollapse,
}: SidebarBodyProps) {
  return (
    <>
      {/* Brand */}
      <div className="px-4 pb-3 pt-4">
        <div className="flex items-center gap-2.5">
          <div className="h-2 w-2 flex-shrink-0 rounded-full bg-gradient-to-br from-[#ED5C32] to-[#EF8935]" />
          <h1 className="sb-title text-base font-bold tracking-tight">
            Angry Box Hub
          </h1>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Recolher barra lateral"
              aria-expanded={true}
              title="Recolher"
              className="ml-auto rounded-lg p-1.5 sb-icon-btn transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ED5C32]"
            >
              <AppIcon name="collapse" />
            </button>
          )}
        </div>
      </div>

      {/* Nav — os módulos; Configurações fica fixo no fundo, junto ao utilizador. */}
      <nav aria-label="Navegação principal" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4">
        {splitBottom(tree).main.map((entry) => {
          if (entry.kind === "item") {
            return (
              <NavItemLink key={entry.path} item={entry} onClick={onNavClick} badge={entry.badgeKey ? badges[entry.badgeKey] : 0} />
            );
          }
          return (
            <NavGroupSection
              key={entry.id}
              group={entry}
              expanded={isGroupExpanded(entry.id)}
              active={isGroupActive(entry.id)}
              onToggle={() => toggleGroup(entry.id)}
              onNavClick={onNavClick}
              badges={badges}
            />
          );
        })}
      </nav>

      {/* Fundo da barra: Configurações (abre no sítio, como os outros módulos) */}
      {splitBottom(tree).bottom.length > 0 && (
        <nav aria-label="Configurações" className="border-t sb-divider px-3 py-2">
          {splitBottom(tree).bottom.map((entry) =>
            entry.kind === "group" ? (
              <NavGroupSection
                key={entry.id}
                group={entry}
                expanded={isGroupExpanded(entry.id)}
                active={isGroupActive(entry.id)}
                onToggle={() => toggleGroup(entry.id)}
                onNavClick={onNavClick}
                badges={badges}
                extra={<AppearancePicker />}
              />
            ) : (
              <NavItemLink key={entry.path} item={entry} onClick={onNavClick} badge={entry.badgeKey ? badges[entry.badgeKey] : 0} />
            ),
          )}
        </nav>
      )}

      {/* Footer */}
      <div className="border-t sb-divider px-3 py-3">
        <p className="sb-muted truncate px-3 text-xs">{userEmail}</p>
        <button
          type="button"
          onClick={onSignOut}
          className="sb-link mt-1 w-full rounded-lg px-3 py-1.5 text-left text-sm font-medium transition-colors"
        >
          Sair
        </button>
        {/* Logótipo Mezza (escuro no ficheiro) clareado para a barra escura; o ponto laranja mantém-se. */}
        <p className="mt-3 flex items-end justify-end gap-1.5 px-3 text-[11px] sb-muted" aria-label="Desenvolvido por Mezza">
          <span className="pb-0.5 leading-none opacity-80">by</span>
          <img src="/mezza-logo.png" alt="Mezza" className="sb-logo h-7 w-auto" />
        </p>
      </div>
    </>
  );
}

// ── Sidebar (public export) ───────────────────────────────────────────────────

export function Sidebar() {
  const {
    tree,
    isGroupExpanded,
    isGroupActive,
    toggleGroup,
    userEmail,
    mobileOpen,
    openMobile,
    closeMobile,
    signOut,
    badges,
    collapsed,
    toggleCollapsed,
  }: UseSidebarResult = useSidebar();
  const [skin] = useAppearance();
  // Largura atual da barra para os ecrãs em ecrã inteiro (ex.: ficha da fatura) começarem ao lado dela
  // em vez de ficarem por baixo (2026-12-08).
  useEffect(() => {
    const root = window.document.documentElement;
    root.style.setProperty("--app-sidebar-w", collapsed ? "72px" : "240px");
    return () => {
      root.style.removeProperty("--app-sidebar-w");
    };
  }, [collapsed]);

  const bodyProps: SidebarBodyProps = {
    tree,
    isGroupExpanded,
    isGroupActive,
    toggleGroup,
    userEmail,
    onNavClick: closeMobile,
    onSignOut: signOut,
    badges,
  };

  return (
    <>
      {/* Desktop sidebar */}
      {/* Recolhida: 72 px só com ícones; o conteúdo ocupa a largura libertada (main é flex-1). */}
      {/* Presa ao ecrã enquanto a página rola (o menu rola por dentro): as Configurações, no fundo da barra,
          ficam sempre à vista — antes a barra esticava até ao fim de páginas compridas (piloto, 2026-12-05). */}
      {/* md:z-50: a barra (sticky) tem de ficar acima da página — senão os submenus da barra encolhida e as
          dicas abrem por trás de tudo o que na página tem camada (barras fixas, cartões de vidro, filtros). */}
      <aside data-sb-skin={skin} className={`hidden flex-shrink-0 flex-col ${SIDEBAR_BG} md:sticky md:top-0 md:z-50 md:flex md:h-screen md:self-start ${collapsed ? "w-[72px]" : "w-60"}`}>
        {collapsed ? (
          <CollapsedSidebarBody tree={tree} isGroupActive={isGroupActive} badges={badges} onExpand={toggleCollapsed} onSignOut={signOut} />
        ) : (
          <SidebarBody {...bodyProps} onNavClick={() => {}} onCollapse={toggleCollapsed} />
        )}
      </aside>

      {/* Mobile top bar */}
      <div data-sb-skin={skin} className={`fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-3 ${SIDEBAR_BG} px-4 md:hidden`}>
        <button
          type="button"
          onClick={openMobile}
          className="sb-icon-btn rounded-lg p-1 transition-colors"
          aria-label="Abrir menu"
        >
          <HamburgerIcon />
        </button>
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-1.5 rounded-full bg-gradient-to-br from-[#ED5C32] to-[#EF8935]" />
          <span className="sb-title text-sm font-bold tracking-tight">
            Angry Box Hub
          </span>
        </div>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-sm md:hidden"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      {/* Mobile drawer */}
      <aside
        data-sb-skin={skin}
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col ${SIDEBAR_BG} shadow-xl transition-transform duration-200 md:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <SidebarBody {...bodyProps} />
      </aside>
    </>
  );
}
