import type { PayableItem } from "../../../domain/services/payables.ts";
import { dmy, eur } from "../format.ts";

/** Formatos do calendário (datas por extenso, valores curtos para caber nas células). */

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const DOW_SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const dayNum = (ymd: string) => +ymd.slice(8, 10);
export function longDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${dmy(ymd)}`;
}
/** Valor curto para caber numa célula: «1,2 mil €» a partir de 1 000 €. */
export function shortEur(cents: number): string {
  const v = cents / 100;
  if (Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} mil €`;
  return `${Math.round(v).toLocaleString("pt-PT")} €`;
}
export const money = (i: PayableItem) => `${i.estimated ? "≈ " : ""}${eur(i.openCents || i.totalCents)}`;


/** Os três protótipos em análise (pedido de 2026-12-04): a mesma lógica, três desenhos. */
export type CalendarVariant = "grid" | "flow" | "heat";
/** Link direto para um protótipo: `?prototipo=a|b|c`. */
export const VARIANT_BY_LETTER: Record<string, CalendarVariant> = { a: "grid", b: "flow", c: "heat" };
