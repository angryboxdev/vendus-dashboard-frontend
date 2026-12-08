import type { Holiday } from "../../domain/entities/holiday.ts";
import type { ListHolidaysPort } from "../../domain/ports/in/finance.ports.ts";
import type { HolidaysPort } from "../../domain/ports/out/holidays.port.ts";

/** Feriados para o calendário de pagamentos. Só informação: uma falha nunca impede o calendário. */
export class ListHolidaysUseCase implements ListHolidaysPort {
  private readonly port: HolidaysPort;
  constructor(port: HolidaysPort) {
    this.port = port;
  }
  async execute(from: string, to: string): Promise<Holiday[]> {
    const list = await this.port.list(from, to).catch(() => [] as Holiday[]);
    // Um por dia (se a empresa tiver dois no mesmo dia, junta os nomes).
    const byDay = new Map<string, Holiday>();
    for (const h of list) {
      const prev = byDay.get(h.date);
      byDay.set(h.date, prev ? { ...prev, name: `${prev.name} · ${h.name}` } : h);
    }
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
}
