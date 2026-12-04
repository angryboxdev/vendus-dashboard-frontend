import { describe, expect, it } from "vitest";
import { buildPaymentCalendar, calendarRange, calendarTitle, shiftAnchor } from "./payment-calendar.ts";
import type { PayableItem } from "./payables.ts";

const TODAY = "2026-12-04";
const item = (key: string, dueDate: string | null, openCents: number, o: Partial<PayableItem> = {}): PayableItem => ({
  key,
  kind: "invoice",
  sourceId: key,
  supplierId: null,
  payeeName: key,
  reference: key,
  categoryId: null,
  dueDate,
  openCents,
  totalCents: openCents || 1_000,
  estimated: false,
  state: openCents ? { kind: dueDate && dueDate < TODAY ? "overdue" : "to_pay", remainingCents: openCents, ...(dueDate && dueDate < TODAY ? { daysOverdue: 1 } : {}) } as PayableItem["state"] : { kind: "paid_confirmed" },
  missingInvoice: false,
  suggestedInvoiceIds: [],
  ...o,
});

describe("calendarRange", () => {
  it("mês = semanas completas de segunda a domingo; semana = segunda a domingo", () => {
    expect(calendarRange("month", "2026-12-04")).toEqual({ from: "2026-11-30", to: "2027-01-03", scopeFrom: "2026-12-01", scopeTo: "2026-12-31" });
    expect(calendarRange("week", "2026-12-04")).toMatchObject({ from: "2026-11-30", to: "2026-12-06" });
    expect(shiftAnchor("month", "2026-12-04", 1)).toBe("2027-01-01");
    expect(shiftAnchor("week", "2026-12-04", -1)).toBe("2026-11-27");
    expect(calendarTitle("month", "2026-12-04")).toBe("dezembro 2026");
  });
});

describe("buildPaymentCalendar", () => {
  const items = [
    item("atrasada", "2026-11-20", 10_000),
    item("renda", "2026-12-08", 180_000),
    item("luz", "2026-12-15", 60_000, { estimated: true }),
    item("salarios", "2026-12-31", 1_240_000),
    item("paga", "2026-12-08", 0),
    item("sem-data", null, 5_000),
  ];
  const cal = buildPaymentCalendar(items, { scope: "month", anchor: TODAY, today: TODAY, balance: { balanceCents: 1_500_000, asOf: "2026-11-30" }, thresholdCents: 100_000 });
  const day = (d: string) => cal.days.find((x) => x.date === d)!;

  it("atrasadas na faixa (não nos dias passados); pagas à parte; sem vencimento contadas", () => {
    expect(cal.overdue.items.map((i) => i.key)).toEqual(["atrasada"]);
    expect(cal.days.filter((d) => d.isPast).every((d) => d.due.length === 0)).toBe(true);
    expect(day("2026-12-08").due.map((i) => i.key)).toEqual(["renda"]);
    expect(day("2026-12-08").paid.map((i) => i.key)).toEqual(["paga"]);
    expect(cal.noDue.map((i) => i.key)).toEqual(["sem-data"]);
  });

  it("carga relativa ao dia mais pesado; previsto à parte", () => {
    expect(day("2026-12-31").load).toBe(4);
    expect(day("2026-12-08").load).toBe(1);
    expect(day("2026-12-15")).toMatchObject({ estimatedCents: 60_000, totalCents: 60_000 });
    expect(cal.estimatedCents).toBe(60_000);
  });

  it("saldo previsto: atrasadas saem hoje; abaixo do limite no dia dos salários; inclui as estimativas", () => {
    expect(day("2026-12-03").balanceCents).toBeNull();
    expect(day(TODAY).balanceCents).toBe(1_500_000 - 10_000);
    expect(day("2026-12-15").balanceCents).toBe(1_500_000 - 10_000 - 180_000 - 60_000);
    expect(day("2026-12-31")).toMatchObject({ balanceCents: 10_000, belowThreshold: true });
    expect(cal.firstBelow).toBe("2026-12-31");
    expect(cal.estimatedInBalanceCents).toBe(60_000);
  });

  it("sem extratos não há saldo previsto", () => {
    const c = buildPaymentCalendar(items, { scope: "week", anchor: TODAY, today: TODAY, balance: null, thresholdCents: 0 });
    expect(c.days.every((d) => d.balanceCents === null)).toBe(true);
    expect(c.endBalanceCents).toBeNull();
  });
});
