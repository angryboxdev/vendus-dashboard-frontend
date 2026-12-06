import type { ReadSource } from "../../domain/entities/invoice.ts";

export const READ_SOURCE_LABEL: Record<ReadSource, string> = {
  qr_at: "QR da AT",
  layout: "Modelo do fornecedor",
  ai: "Leitura por IA",
  unknown: "Leitura não indicada",
};

export function eur(cents: number): string {
  return (cents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });
}

/** YYYY-MM-DD → 28/11/2026 */
export function dmy(ymd: string | null): string {
  if (!ymd) return "—";
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
}

export function todayYmd(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "123,45" | "123.45" | "1 234,5" → cêntimos (null se inválido). */
export function parseEuro(text: string): number | null {
  const clean = text.replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

const DOW_LOWER = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** «qui» (ou «qui · out» quando a lista cobre vários meses) para pôr por baixo do dia. */
export function weekdayShort(ymd: string, withMonth = false): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${DOW_LOWER[d.getUTCDay()]}${withMonth ? ` · ${MONTH_SHORT[d.getUTCMonth()]}` : ""}`;
}

/**
 * Nome curto numa só linha (2026-12-06): as primeiras `words` palavras e «…». O nome inteiro vai no
 * `title`. Ex.: «MAKRO CASH & CARRY PORTUGAL, S.A.» → «MAKRO CASH &…».
 */
export function shortName(name: string, words = 3): string {
  const parts = name.trim().split(/\s+/);
  return parts.length <= words ? name.trim() : `${parts.slice(0, words).join(" ").replace(/[,;.\-–]+$/, "")}…`;
}
