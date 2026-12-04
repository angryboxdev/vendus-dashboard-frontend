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
export const THEMES: Array<{ key: FinanceTheme; label: string; hint: string }> = [
  { key: "moderna", label: "Moderna", hint: "Vidro claro e nítido" },
  { key: "ousada", label: "Ousada", hint: "Escuro com brilhos laranja" },
  { key: "criativa", label: "Criativa", hint: "Aurora com as cores da marca" },
];
