import { describe, expect, test } from "vitest";
import { withPast } from "../db/past.js";
import { buildSeed } from "../db/scenario.js";
import { scopeRows } from "../modules/scope.js";
import { analyticsOf } from "./analytics.js";
import { calendarOf } from "./calendar.js";
import { DEMO_TODAY } from "./clock.js";
import { assess } from "./health.js";
import type { Rows } from "./rows.js";

const rows = withPast(buildSeed());
const of = (r: Rows = rows, who = "manager", factory = "dhk3") => {
  const persona = r.personas.find((p) => p.id === who)! as Parameters<typeof scopeRows>[1];
  return analyticsOf(r, scopeRows(r, persona), persona.role, factory, DEMO_TODAY);
};

describe("the sample's past", () => {
  test("leaves the orders in hand exactly as they were, and is the same every time", () => {
    const now = buildSeed();
    for (const o of now.orders) expect(JSON.stringify(assess(rows, o, DEMO_TODAY))).toBe(JSON.stringify(assess(now, o, DEMO_TODAY)));
    expect(withPast(buildSeed())).toEqual(rows);
  });

  test("every past order is complete, closed, on working days and over before today", () => {
    const { isWorkingDay } = calendarOf(rows);
    const past = rows.orders.filter((o) => !buildSeed().orders.some((x) => x.id === o.id));
    expect(past.length).toBeGreaterThan(40);
    for (const o of past) {
      const h = assess(rows, o, DEMO_TODAY);
      expect([o.id, h.closed, h.shipped, h.problem, h.stages.map((s) => s.good)]).toEqual([o.id, true, o.qty, null, Array(4).fill(o.qty)]);
    }
    for (const r of rows.productionReports) expect([r.good >= 0, isWorkingDay(r.reportDate), r.reportDate < DEMO_TODAY]).toEqual([true, true, true]);
    for (const d of [...rows.departures, ...rows.materialEvents.filter((e) => e.kind === "receipt")]) expect([d.date <= DEMO_TODAY, isWorkingDay(d.date)]).toEqual([true, true]);
  });
});

describe("load", () => {
  test("covers the weeks behind and ahead, and no past week is above full", () => {
    const { weeks, lines } = of();
    expect([lines, weeks.filter((w) => w.when === "now").length, weeks.filter((w) => w.when === "ahead").length]).toEqual([8, 1, 6]);
    for (const w of weeks.filter((x) => x.when === "past")) expect(w.load).toBeLessThanOrEqual(1);
  });

  test("a week is the lines that reported over the lines there are", () => {
    const one: Rows = { ...rows, productionReports: rows.productionReports.filter((r) => r.lineId === "dhk3-L1" && r.reportDate >= "2026-09-05" && r.reportDate <= "2026-09-10") };
    const worked = new Set(one.productionReports.map((r) => r.reportDate)).size;
    expect(of(one).weeks.find((w) => w.start === "2026-09-05")!.load).toBeCloseTo(worked / 48);
    /* Weeks before the first report are left out, not shown as empty. */
    expect(of(one).weeks[0].start).toBe("2026-09-05");
  });

  test("is the same for everyone, whoever's orders fill it", () => expect(of(rows, "rafi").weeks).toEqual(of().weeks));
});

test("a line is measured against its share of the plan", () => {
  const just: Rows = { ...rows, productionReports: rows.productionReports.filter((r) => r.orderId === "po-2048" && r.reportDate >= "2026-12-17") };
  const seven = of(just).records.find((l) => l.id === "dhk3-L7")!;
  /* 740 of its 1,000 on each of the last three days. */
  expect([seven.days, seven.perDay, Math.round(seven.ofPlan * 100)]).toEqual([3, 740, 74]);
  expect(of(just).records.map((l) => l.name)).toEqual(["Line 5", "Line 6", "Line 7"]);
  expect(of().records.map((l) => l.name)).toEqual(["Line 1", "Line 2", "Line 3", "Line 4", "Line 5", "Line 6", "Line 7", "Line 8"]);
});

test("a supplier's promise is judged by its first date, and an open order is not judged yet", () => {
  const req = { id: "m", orderId: "po-2051", item: "Knit", colour: null, unit: "m", requiredQty: 100, neededFor: "cutting" as const, needBy: "2026-12-10", supplierId: "pearl", chosenBy: "buyer" as const };
  const event = (id: string, kind: "commitment" | "receipt", date: string, supersedesId: string | null = null) => ({ id, requirementId: "m", kind, qty: 100, date, state: "confirmed" as const, sourceType: "x", actorId: "nadia", recordedAt: `${date}T10:00:00+06:00`, supersedesId });
  const add = (...events: Rows["materialEvents"]): Rows => ({ ...rows, materialRequirements: [...rows.materialRequirements, req], materialEvents: [...rows.materialEvents, ...events] });
  const pearl = (r: Rows) => of(r).suppliers.find((s) => s.id === "pearl");
  expect(pearl(add(event("a", "commitment", "2026-12-05"), event("b", "commitment", "2026-12-09", "a"), event("c", "receipt", "2026-12-09")))).toMatchObject({ deliveries: 1, kept: 0, lateBy: 4, buyerChose: 1 });
  expect(pearl(add(event("a", "commitment", "2026-12-05"), event("c", "receipt", "2026-12-05")))).toMatchObject({ deliveries: 1, kept: 1, lateBy: 0 });
  expect(pearl(add(event("a", "commitment", "2026-12-05")))).toBeUndefined();
});

test("late orders carry their side, cost and who was asked; the floor gets none of it", () => {
  const { late, shipped, rescued } = of();
  expect([late!.length, rescued]).toEqual([10, 10]);
  expect(shipped).toBeGreaterThan(rescued);
  expect(late!.filter((o) => o.side === "factory").every((o) => o.asked === null)).toBe(true);
  expect(late!.some((o) => o.side === "buyer" && o.asked === null)).toBe(true);
  expect(late!.find((o) => o.po === "PO-1112")).toMatchObject({ side: "buyer", days: 3, cost: 9840, kg: 2460, asked: 9840, paid: 4920 });
  expect(of(rows, "jahid").late).toBeNull();
  /* A merchandiser's list holds only their own orders. */
  const own = new Set(rows.orders.filter((o) => o.merchandiserId === "rafi").map((o) => o.poNumber));
  expect(of(rows, "rafi").late!.every((o) => own.has(o.po))).toBe(true);
});

test("a new company gets empty answers, not errors", () => {
  const none = { ...buildSeed(), orders: [], orderStages: [], productionReports: [], materialRequirements: [], materialEvents: [], lines: [], shipments: [], events: [] };
  expect(of(none)).toMatchObject({ lines: 0, weeks: [], records: [], stops: [], suppliers: [], shipped: 0, late: [], room: { lineDays: 0 } });
});
