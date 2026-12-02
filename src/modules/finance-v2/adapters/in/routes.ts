/** Rotas do protótipo (só Admin; sem entrada no menu até ser aprovado). */
export const PROTOTYPE_BASE = "/prototipo/financeiro";
export const INVOICES_PATH = `${PROTOTYPE_BASE}/faturas`;
/** Revisão (faturas por rever). */
export const REVIEW_PATH = `${PROTOTYPE_BASE}/faturas/rever`;
export const SETTINGS_PATH = "/prototipo/configuracoes/faturas";

/** Ficha da fatura (confirmadas). */
export const sheetPath = (id: string) => `${PROTOTYPE_BASE}/faturas/${encodeURIComponent(id)}`;
export const reviewPath = (id: string) => `${REVIEW_PATH}/${encodeURIComponent(id)}`;
