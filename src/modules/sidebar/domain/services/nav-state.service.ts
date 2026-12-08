import type { NavItem, SidebarNavEntry } from "../entities/nav-item.ts";
import type { SidebarUser } from "../entities/sidebar-user.ts";
import { canOpenPath } from "../../../access/domain/services/access-ui.service.ts";

/**
 * Menu V1 (protótipo, 2026-10-27): Rentabilidade é um clique direto para o Mapa. Receitas, Custos Fixos e Custos
 * Variáveis saem do MENU — as rotas e os dados ficam (os ajustes manuais da DRE continuam nessas páginas).
 */
/** Fornecedores: módulo próprio, fora do Financeiro (2026-12-06). Mesma rota (e permissão) de sempre. */
const SUPPLIERS_ITEM: NavItem = { kind: "item", path: "/financial/suppliers", label: "Fornecedores", icon: "suppliers" };

const PROFITABILITY_ITEM: NavItem = {
  kind: "item",
  path: "/dre/demonstrativo",
  label: "Mapa de rentabilidade",
  icon: "profitability",
  match: ["/dre/receita-bruta", "/dre/custos-fixos", "/dre/custos-variaveis"],
};

// Mesmas rotas e ecrãs; só os nomes e o agrupamento (task «Stock inteligente» V4 §1).
const STOCK_ITEMS: NavItem[] = [
  { kind: "item", path: "/stock/stock", label: "Artigos e ingredientes" },
  // Inventário: um só item; Stock atual, Movimentos, Contagens e Compras por rever são separadores dentro da página.
  { kind: "item", path: "/stock/inventario", label: "Inventário", match: ["/stock/movimentacoes", "/stock/historico-movimentos", "/stock/contagens", "/stock/compras-por-rever"] },
  { kind: "item", path: "/stock/planeamento", label: "Reposição e planeamento" },
  // Fichas técnicas (V7): página única com Pratos | Preparações | Análise de custos.
  { kind: "item", path: "/stock/fichas-tecnicas", label: "Fichas técnicas" },
];

/** Itens do grupo em blocos: soltos, ou um subgrupo com os seus itens seguidos. */
export function chunkBySubgroup(items: NavItem[]): ({ kind: "item"; item: NavItem } | { kind: "subgroup"; label: string; items: NavItem[] })[] {
  const out: ({ kind: "item"; item: NavItem } | { kind: "subgroup"; label: string; items: NavItem[] })[] = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (item.subgroup && last?.kind === "subgroup" && last.label === item.subgroup) last.items.push(item);
    else if (item.subgroup) out.push({ kind: "subgroup", label: item.subgroup, items: [item] });
    else out.push({ kind: "item", item });
  }
  return out;
}

/** Caminhos do RH antigo (hoje redirecionam para o Novo RH). */
export const LEGACY_HR_PATHS = ["/hr/overview", "/hr/people", "/hr/schedules", "/hr/calendar", "/hr/ferias", "/hr/assiduidade", "/hr/pedidos", "/hr/historico", "/hr/employees"] as const;

// Recursos Humanos: as áreas do Novo RH. «Mais» junta Documentos, Relatórios e Organograma;
// o «RH antigo» saiu do menu (pedido do utilizador em 2026-10-22; os caminhos antigos redirecionam).
const HR_ITEMS: NavItem[] = [
  { kind: "item", path: "/hr/novo", label: "Visão geral", end: true, icon: "overview" },
  { kind: "item", path: "/hr/novo/pessoas", label: "Colaboradores", icon: "people" },
  { kind: "item", path: "/hr/novo/escalas", label: "Escalas", icon: "rosters" },
  { kind: "item", path: "/hr/novo/assiduidade", label: "Assiduidade", icon: "attendance" },
  { kind: "item", path: "/hr/novo/ausencias", label: "Ausências", icon: "absences" },
  { kind: "item", path: "/hr/novo/documentos", label: "Mais", icon: "more", match: ["/hr/novo/documentos", "/hr/novo/relatorios", "/hr/novo/organograma"] },
];

const CRM_ITEMS: NavItem[] = [
  { kind: "item", path: "/crm", label: "Dashboard", end: true },
  { kind: "item", path: "/crm/customers", label: "Clientes" },
  { kind: "item", path: "/crm/parameters", label: "Parâmetros" },
];

// Fluxo de caixa passa para o Financeiro (mesma página e rota). Declaração de Vendas passa para Operação.
// Categorias passou para Configurações e Fornecedores para uma entrada própria (2026-12-06).
const FINANCIAL_ITEMS: NavItem[] = [
  { kind: "item", path: "/financial/invoices", label: "Faturas" },
  { kind: "item", path: "/financial/recurrences", label: "Recorrências" },
  { kind: "item", path: "/financial/bank-statements", label: "Conciliação bancária" },
  { kind: "item", path: "/dre/fluxo-caixa", label: "Fluxo de caixa" },
  { kind: "item", path: "/dre/conferencia-vendas", label: "Conferência de vendas" },
  { kind: "item", path: "/dre/plataformas", label: "Plataformas de delivery" },
  { kind: "item", path: "/financial/accounting", label: "Contabilidade" },
];

// Operação (proposta): o dia a dia das vendas — páginas que já existem, nas mesmas rotas.
const OPERATIONS_ITEMS: NavItem[] = [
  { kind: "item", path: "/cash-closings", label: "Fechos de Caixa" },
  { kind: "item", path: "/financial/sales-declaration", label: "Declaração de Vendas" },
  { kind: "item", path: "/air-menu", label: "Air Menu" },
  { kind: "item", path: "/vendus", label: "Vendus" },
  { kind: "item", path: "/analise-vendas", label: "Análise de Vendas" },
];

// Vendas: faturação certificada AT (testes). Só aparece a quem tem `sales.invoicing` (por omissão, só o Admin).
const SALES_ITEMS: NavItem[] = [
  { kind: "item", path: "/pos", label: "Abrir POS" },
  { kind: "item", path: "/vendas/emitir", label: "Emitir documento" },
  { kind: "item", path: "/vendas/documentos", label: "Documentos" },
  { kind: "item", path: "/vendas/series", label: "Séries" },
  { kind: "item", path: "/vendas/saft", label: "SAF-T" },
  { kind: "item", path: "/vendas/produtos", label: "Produtos" },
  { kind: "item", path: "/vendas/caixa", label: "Caixa (POS)" },
];

/**
 * Configurações (fim do menu, junto ao bloco do utilizador): as entradas que já existiam — mesmas rotas e
 * permissões — e as integrações técnicas. Sem página «Integrações» vazia: o subgrupo leva aos ecrãs reais.
 */
const SETTINGS_ITEMS: NavItem[] = [
  { kind: "item", path: "/empresa", label: "Empresa e Estrutura" },
  { kind: "item", path: "/admin/users", label: "Utilizadores e permissões", match: ["/admin/access-profiles"] },
  // Categorias do financeiro (2026-12-06: «vai para dentro de Configurações»). Mesma rota e permissão.
  { kind: "item", path: "/financial/cost-centers", label: "Categorias" },
  // Um destino único (sem terceiro nível): a página Integrações lista Faturas por email e Tokens de dispositivo.
  { kind: "item", path: "/configuracoes/integracoes", label: "Integrações", match: ["/configuracoes/integracoes/faturas-por-email", "/admin/location-tokens"] },
];

export function buildTree(user: SidebarUser): SidebarNavEntry[] {
  const entries: SidebarNavEntry[] = [
    PROFITABILITY_ITEM,
    {
      kind: "group",
      id: "stock",
      label: "Gestão de Stock",
      icon: "stock",
      basePath: "/stock",
      items: STOCK_ITEMS,
    },
    {
      kind: "group",
      id: "hr",
      label: "Recursos Humanos",
      icon: "people",
      basePath: "/hr",
      items: HR_ITEMS,
    },
    {
      kind: "group",
      id: "crm",
      label: "CRM",
      icon: "crm",
      basePath: "/crm",
      items: CRM_ITEMS,
    },
    {
      kind: "group",
      id: "financial",
      label: "Financeiro",
      icon: "financial",
      basePath: "/financial",
      items: FINANCIAL_ITEMS,
    },
    SUPPLIERS_ITEM,
    {
      kind: "group",
      id: "operations",
      label: "Operação",
      icon: "cashClosings",
      basePath: "/operacao",
      items: OPERATIONS_ITEMS,
    },
    {
      kind: "group",
      id: "sales",
      label: "Vendas",
      icon: "documents",
      basePath: "/vendas",
      items: SALES_ITEMS,
    },
    {
      kind: "group",
      id: "settings",
      label: "Configurações",
      icon: "settings",
      basePath: "/configuracoes",
      items: SETTINGS_ITEMS,
    },
  ];

  const access = user.access;
  // Sem acesso efetivo carregado: comportamento antigo (itens de administração só para admin).
  const allowed = (path: string) =>
    access
      ? canOpenPath({ isAdmin: access.isAdmin, portalOnly: access.portalOnly, permissions: { ...access.permissions } }, path)
      : // Sem acesso carregado: administração, a faturação em testes (/vendas) e o POS só para admin.
        !(path.startsWith("/admin") || path.startsWith("/vendas") || path.startsWith("/pos")) || user.role === "admin";

  return entries.flatMap((entry): SidebarNavEntry[] => {
    if (entry.kind === "item") return allowed(entry.path) ? [entry] : [];
    const items = entry.items.filter((i) => allowed(i.path));
    return items.length > 0 ? [{ ...entry, items }] : [];
  });
}

export function resolveActiveGroup(
  tree: SidebarNavEntry[],
  currentPath: string,
): string | null {
  // Primeiro pelos destinos (Fluxo de caixa vive em /dre/… mas é do Financeiro; Declaração de Vendas vive em
  // /financial/… mas é da Operação); depois pelo prefixo do grupo (ecrãs internos sem item próprio).
  for (const entry of tree) {
    if (entry.kind === "group" && entry.items.some((i) => [i.path, ...(i.match ?? [])].some((p) => isItemActive(p, currentPath)))) {
      return entry.id;
    }
  }
  // Uma entrada de topo que corresponde (ex.: Fornecedores em /financial/suppliers) não abre o grupo do prefixo.
  if (tree.some((e) => e.kind === "item" && [e.path, ...(e.match ?? [])].some((p) => isItemActive(p, currentPath)))) return null;
  for (const entry of tree) {
    if (entry.kind === "group" && currentPath.startsWith(entry.basePath)) {
      return entry.id;
    }
  }
  return null;
}

export function isItemActive(
  path: string,
  currentPath: string,
  end = false,
): boolean {
  if (end) return currentPath === path;
  return currentPath === path || currentPath.startsWith(path + "/");
}


/** Grupo fixo no fundo da barra, junto ao utilizador (Menu V1: pedido do utilizador). */
export const BOTTOM_GROUP_ID = "settings";

/** Separa os módulos da lista principal do grupo fixo no fundo (Configurações). */
export function splitBottom(tree: SidebarNavEntry[]): { main: SidebarNavEntry[]; bottom: SidebarNavEntry[] } {
  const isBottom = (e: SidebarNavEntry) => e.kind === "group" && e.id === BOTTOM_GROUP_ID;
  return { main: tree.filter((e) => !isBottom(e)), bottom: tree.filter(isBottom) };
}
