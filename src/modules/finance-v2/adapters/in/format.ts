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
