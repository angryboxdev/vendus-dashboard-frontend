/** Caminhos e formatos da Conciliação no novo desenho (Conciliação V4, 2026-12-06). */
export const BANKS_PATH = "/financial/bank-statements";
export const accountPath = (bankId: string, accountId: string) => `${BANKS_PATH}/banks/${bankId}/accounts/${accountId}`;
export const monthPath = (bankId: string, accountId: string, y: number, m: number) => `${accountPath(bankId, accountId)}/${y}/${m}`;
/** A página atual (anterior) do mesmo sítio — sempre ao alcance. */
export const legacy = (path: string) => `${path}${path.includes("?") ? "&" : "?"}anterior=1`;

export const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const eurC = (cents: number) => `${(cents / 100).toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const dmyIso = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

