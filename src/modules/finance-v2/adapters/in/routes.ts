/** Rotas do protótipo (só Admin; sem entrada no menu até ser aprovado). */
export const PROTOTYPE_BASE = "/prototipo/financeiro";
export const INVOICES_PATH = `${PROTOTYPE_BASE}/faturas`;
/** Revisão (faturas por rever). */
/** «A pagar» (grilling de 2026-12-04). */
export const PAYABLES_PATH = `${PROTOTYPE_BASE}/a-pagar`;
/** «Empréstimos» (módulo loans, 2026-12-07). */
export const LOANS_PATH = `${PROTOTYPE_BASE}/emprestimos`;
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

/** Onde vivem as páginas: o protótipo, ou o ecrã a sério em /financial/invoices (fase 4). */
export interface FinancePaths {
  invoices: string;
  review: (id: string) => string;
  sheet: (id: string) => string;
  /** Página atual (antiga) de Faturas — só no ecrã a sério. */
  previous: string | null;
}

export const PROTOTYPE_PATHS: FinancePaths = { invoices: INVOICES_PATH, review: reviewPath, sheet: sheetPath, previous: null };

export const LIVE_INVOICES_PATH = "/financial/invoices";
export const LIVE_PATHS: FinancePaths = {
  invoices: LIVE_INVOICES_PATH,
  review: (id) => `${LIVE_INVOICES_PATH}/rever/${encodeURIComponent(id)}`,
  sheet: (id) => `${LIVE_INVOICES_PATH}/${encodeURIComponent(id)}`,
  previous: `${LIVE_INVOICES_PATH}/anterior`,
};

/** Página atual (anterior) das Recorrências: o detalhe, editar e o histórico continuam lá até à fase 2. */
export const LEGACY_RECURRENCES = {
  detail: (id: string) => `/financial/recurrences/${encodeURIComponent(id)}`,
  month: (period: string) => `/financial/recurrences/monthly/${period.slice(0, 4)}/${+period.slice(5, 7)}`,
};
