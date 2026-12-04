/**
 * Estilo «vidro» do protótipo do Financeiro — classes semânticas cujo aspeto depende do tema
 * (`finance-v2-themes.css`: moderna, ousada, criativa). Pedido explícito do utilizador; exceção às
 * regras do Design System Mezza, só neste módulo.
 */

/** Fundo dos ecrãs (o desfoque precisa de algo por trás). */
export const GLASS_BACKDROP = "fv2-backdrop";
/** Painel lateral translúcido. */
export const GLASS_PANEL = "fv2-panel";
/** Cartão de vidro. */
export const GLASS_CARD = "fv2-card";
/** Barras de topo/rodapé. */
export const GLASS_BAR = "fv2-bar";
/** Pílula flutuante (barra do PDF, barra de guardar). */
export const GLASS_PILL = "fv2-pill";

export type FinanceTheme = "moderna" | "ousada" | "criativa";

/** Tema principal: o que o utilizador vê sem escolher nada. */
export const DEFAULT_THEME: FinanceTheme = "moderna";

/**
 * Os nomes internos (moderna/ousada/criativa) nunca aparecem ao utilizador: o seletor mostra só um
 * ícone (`icon`) e a dica `label` ao passar o rato. Ordem: principal primeiro, secundários depois.
 */
export const THEMES: Array<{ key: FinanceTheme; icon: "sun" | "moon" | "sparkles"; label: string }> = [
  { key: "moderna", icon: "sun", label: "Claro (padrão)" },
  { key: "ousada", icon: "moon", label: "Escuro" },
  { key: "criativa", icon: "sparkles", label: "Cores da marca" },
];
