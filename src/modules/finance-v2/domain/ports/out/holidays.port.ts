import type { Holiday } from "../../entities/holiday.ts";

/** Feriados da empresa num intervalo (nacionais, municipais e os que a empresa acrescentou). */
export interface HolidaysPort {
  list(from: string, to: string): Promise<Holiday[]>;
}
