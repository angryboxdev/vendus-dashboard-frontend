/**
 * Estilo «vidro» (iOS) do protótipo do Financeiro — pedido explícito do utilizador em 2026-12-03
 * (exceção às regras do Design System Mezza, que excluíam glassmorphism). Só neste módulo.
 */

/** Fundo dos ecrãs em vidro: suave, para o desfoque ter o que mostrar. */
export const GLASS_BACKDROP = "bg-gradient-to-br from-surface-app via-brand-50/50 to-navy-900/[0.07]";

/** Painel lateral translúcido. */
export const GLASS_PANEL = "bg-white/35 backdrop-blur-2xl backdrop-saturate-150";

/** Cartão de vidro. */
export const GLASS_CARD = "rounded-3xl border border-white/70 bg-white/60 shadow-card backdrop-blur-xl backdrop-saturate-150";

/** Barras de topo/rodapé. */
export const GLASS_BAR = "border-white/60 bg-white/65 backdrop-blur-xl backdrop-saturate-150";

/** Pílula flutuante (barra do PDF). */
export const GLASS_PILL = "rounded-2xl border border-white/70 bg-white/75 shadow-pop backdrop-blur-xl backdrop-saturate-150";
