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

/** A aparência é escolhida na barra lateral (`lib/appearance.ts`); aqui só se aplica. */
export type { Appearance as FinanceTheme } from "../../../../lib/appearance.ts";
