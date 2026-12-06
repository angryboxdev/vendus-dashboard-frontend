import { apiGet } from "../../../../lib/api.ts";
import type { Holiday } from "../../domain/entities/holiday.ts";
import type { HolidaysPort } from "../../domain/ports/out/holidays.port.ts";

interface CalendarItemDto {
  kind: string;
  date: string;
  title: string;
  holidayType?: Holiday["type"];
}

/** Feriados do calendário da empresa (`GET /api/calendar?kinds=holiday`, o mesmo do RH e da Agenda). */
export class HttpHolidaysAdapter implements HolidaysPort {
  async list(from: string, to: string): Promise<Holiday[]> {
    const q = new URLSearchParams({ from, to, kinds: "holiday" });
    const items = await apiGet<CalendarItemDto[]>(`/api/calendar?${q.toString()}`);
    return items.filter((i) => i.kind === "holiday").map((i) => ({ date: i.date, name: i.title, type: i.holidayType ?? "national" }));
  }
}

/** Protótipo e testes: alguns feriados nacionais fictícios de 2026. */
export class FakeHolidaysAdapter implements HolidaysPort {
  private readonly all: Holiday[] = [
    { date: "2026-10-05", name: "Implantação da República", type: "national" },
    { date: "2026-11-01", name: "Todos os Santos", type: "national" },
    { date: "2026-12-01", name: "Restauração da Independência", type: "national" },
    { date: "2026-12-08", name: "Imaculada Conceição", type: "national" },
    { date: "2026-12-25", name: "Natal", type: "national" },
  ];
  async list(from: string, to: string): Promise<Holiday[]> {
    return this.all.filter((h) => h.date >= from && h.date <= to);
  }
}
