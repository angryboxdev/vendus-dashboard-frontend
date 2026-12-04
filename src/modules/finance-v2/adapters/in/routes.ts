/** Rotas do protótipo (só Admin; sem entrada no menu até ser aprovado). */
export const PROTOTYPE_BASE = "/prototipo/financeiro";
export const INVOICES_PATH = `${PROTOTYPE_BASE}/faturas`;
/** Revisão (faturas por rever). */
/** «A pagar» (grilling de 2026-12-04). */
export const PAYABLES_PATH = `${PROTOTYPE_BASE}/a-pagar`;
export const REVIEW_PATH = `${PROTOTYPE_BASE}/faturas/rever`;
/** Configurações do financeiro (Q25): Categorias, Faturas, Contabilidade, Ramo e módulos. */
export const SETTINGS_BASE = "/prototipo/configuracoes";
export const SETTINGS_CATEGORIES_PATH = `${SETTINGS_BASE}/categorias`;
export const SETTINGS_PATH = `${SETTINGS_BASE}/faturas`;
export const SETTINGS_ACCOUNTING_PATH = `${SETTINGS_BASE}/contabilidade`;
export const SETTINGS_BRANCH_PATH = `${SETTINGS_BASE}/ramo`;

/** Ficha da fatura (confirmadas). */
export const sheetPath = (id: string) => `${PROTOTYPE_BASE}/faturas/${encodeURIComponent(id)}`;
export const reviewPath = (id: string) => `${REVIEW_PATH}/${encodeURIComponent(id)}`;
