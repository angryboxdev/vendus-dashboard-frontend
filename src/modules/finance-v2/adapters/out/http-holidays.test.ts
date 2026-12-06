import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("../../../../lib/api.ts", () => api);

import { HttpHolidaysAdapter } from "./http-holidays.adapter.ts";
import { ListHolidaysUseCase } from "../../application/use-cases/holiday.use-cases.ts";

beforeEach(() => api.apiGet.mockReset());

describe("Feriados no calendário de pagamentos (2026-12-06)", () => {
  it("lê os feriados do calendário da empresa (o mesmo do RH)", async () => {
    api.apiGet.mockResolvedValue([
      { kind: "holiday", date: "2026-12-08", title: "Imaculada Conceição", holidayType: "national" },
      { kind: "event", date: "2026-12-09", title: "Reunião" },
    ]);
    const list = await new HttpHolidaysAdapter().list("2026-11-30", "2027-01-03");
    expect(api.apiGet).toHaveBeenCalledWith("/api/calendar?from=2026-11-30&to=2027-01-03&kinds=holiday");
    expect(list).toEqual([{ date: "2026-12-08", name: "Imaculada Conceição", type: "national" }]);
  });

  it("dois no mesmo dia juntam o nome; uma falha dá lista vazia (o calendário funciona sem eles)", async () => {
    const uc = new ListHolidaysUseCase({
      list: async () => [
        { date: "2026-06-24", name: "São João", type: "municipal" },
        { date: "2026-06-24", name: "Fecho da loja", type: "custom" },
      ],
    });
    expect(await uc.execute("2026-06-01", "2026-06-30")).toEqual([{ date: "2026-06-24", name: "São João · Fecho da loja", type: "municipal" }]);
    expect(await new ListHolidaysUseCase({ list: () => Promise.reject(new Error("sem rede")) }).execute("a", "b")).toEqual([]);
  });
});
