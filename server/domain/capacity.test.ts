import { describe, expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { makeCalendar } from "./calendar.js";
import { checkOrder, loadOf, saturday, type Load } from "./capacity.js";
import { DEMO_TODAY } from "./clock.js";

const calendar = makeCalendar(["2026-12-16"]);
const empty: Load = { lines: 10, perLine: 100, booked: {}, uncounted: 0 };
/* Sat 2 to Thu 7 Jan are six working days; the goods leave three working days later. */
const week = { perLine: 100, from: "2027-01-02", exFactory: "2027-01-11" };

describe("can we take this order", () => {
  test("exactly full is still normal hours, one piece more is overtime", () => {
    expect(checkOrder(empty, calendar, { ...week, qty: 6000 })).toMatchObject({ verdict: "normal", needs: 60, earliest: { normal: "2027-01-11" } });
    expect(checkOrder(empty, calendar, { ...week, qty: 6001 })!.verdict).toBe("overtime");
  });

  test("exactly ten hours a day is within the limit, one piece more is not", () => {
    const most = checkOrder(empty, calendar, { ...week, qty: 7500 })!;
    expect([most.verdict, most.weeks[0].after]).toEqual(["overtime", 1.25]);
    const more = checkOrder(empty, calendar, { ...week, qty: 7501 })!;
    expect(more.verdict).toBe("over_limit");
    expect(more.weeks[0].after).toBeGreaterThan(1.25);
    /* One working day more, in overtime. */
    expect(more.earliest.overtime).toBe("2027-01-12");
  });

  test("work already booked leaves less room, and a full day gives none", () => {
    const busy: Load = { ...empty, booked: { "2027-01-02": 10, "2027-01-03": 14, "2027-01-04": 5 } };
    const a = checkOrder(busy, calendar, { ...week, qty: 3500 })!;
    expect(a.verdict).toBe("normal");
    expect(a.weeks[0].before).toBeCloseTo(29 / 60);
    expect(checkOrder(busy, calendar, { ...week, qty: 3501 })!.verdict).toBe("overtime");
    /* 35 normal, then 2.5 + 0 + 2.5 × 4 in overtime. */
    expect(checkOrder(busy, calendar, { ...week, qty: 4750 })!.verdict).toBe("overtime");
    expect(checkOrder(busy, calendar, { ...week, qty: 4751 })!.verdict).toBe("over_limit");
  });

  test("Fridays and holidays give no room", () => {
    const off = makeCalendar(["2027-01-05"]);
    const a = checkOrder(empty, off, { ...week, qty: 6000 })!;
    expect(a.weeks[0].days).toBe(5);
    expect(a.verdict).toBe("overtime");
    expect(a.earliest.normal).toBe("2027-01-12");
  });

  test("a date with no time to sew does not fit, and no lines gives no answer", () => {
    const a = checkOrder(empty, calendar, { ...week, qty: 100, exFactory: "2027-01-03" })!;
    expect([a.verdict, a.earliest.normal]).toEqual(["over_limit", "2027-01-05"]);
    expect(checkOrder({ ...empty, lines: 0 }, calendar, { ...week, qty: 100 })).toBeNull();
    expect(checkOrder(empty, calendar, { ...week, qty: 0 })).toBeNull();
    expect(checkOrder(empty, calendar, { ...week, qty: 1_000_000 })!.earliest).toEqual({ normal: null, overtime: null });
  });
});

test("the load is what is left to sew, on working days, and never on a Friday", () => {
  const rows = buildSeed();
  const load = loadOf(rows, "dhk3", DEMO_TODAY);
  expect([load.lines, load.uncounted]).toEqual([8, 0]);
  expect(load.perLine).toBeGreaterThan(500);
  for (const day of Object.keys(load.booked)) expect([day >= DEMO_TODAY, new Date(`${day}T00:00:00Z`).getUTCDay() !== 5]).toEqual([true, true]);
  const only = { ...rows, orders: rows.orders.filter((o) => o.id === "po-2048") };
  /* 5,040 left at the 864 a day its three lines have averaged. */
  const reports = rows.productionReports.filter((r) => r.orderId === "po-2048" && r.stage === "sewing");
  const pace = reports.reduce((n, r) => n + r.good, 0) / reports.length;
  expect(Object.values(loadOf(only, "dhk3", DEMO_TODAY).booked).reduce((a, b) => a + b, 0)).toBeCloseTo(5040 / pace);
});

test("a factory with orders but no reports says how many it could not count", () => {
  const rows = { ...buildSeed(), productionReports: [] };
  const load = loadOf(rows, "dhk3", DEMO_TODAY);
  expect([load.perLine, load.booked]).toEqual([null, {}]);
  expect(load.uncounted).toBeGreaterThan(0);
});

test("a week starts on Saturday", () => expect(["2027-01-02", "2027-01-07", "2027-01-08", "2027-01-09"].map(saturday)).toEqual(["2027-01-02", "2027-01-02", "2027-01-02", "2027-01-09"]));
