import { describe, expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { approvalsOf, buyerLostVessel, causesOf } from "./causes.js";
import { DEMO_TODAY } from "./clock.js";
import type { Rows } from "./rows.js";

const PO = "po-2048";
const olive = "mat-po-2048-olive";
const of = (rows: Rows) => causesOf(rows, rows.orders.find((o) => o.id === PO)!, DEMO_TODAY);
/** The story's order, with the supplier of its fabric chosen by one side. */
const start = (chosenBy: "buyer" | "factory" = "buyer"): Rows => {
  const rows = buildSeed();
  return { ...rows, materialRequirements: rows.materialRequirements.map((m) => (m.orderId === PO && m.supplierId === "alba" ? { ...m, chosenBy } : m)) };
};
const promise = (rows: Rows, id: string, date: string, supersedesId: string): Rows => ({
  ...rows,
  materialEvents: [...rows.materialEvents, { id, requirementId: olive, kind: "commitment", qty: 4000, date, state: "confirmed", sourceType: "phone", actorId: "nadia", recordedAt: "2026-12-21T09:45:00+06:00", supersedesId }],
});
const slipped = (chosenBy?: "buyer" | "factory") => promise(start(chosenBy), "p1", "2026-12-28", `${olive}-eta`);

describe("whose delay", () => {
  test("the story: five of six days are the buyer's supplier, and without it the vessel is made", () => {
    const c = of(slipped())!;
    expect([c.days, c.likely]).toEqual([6, "2027-01-02"]);
    expect(c.causes.map((x) => [x.key, x.side, x.days])).toEqual([["buyer:alba", "buyer", 5], ["floor", "factory", 0]]);
    expect(c.other).toBe(1);
    expect(c.withoutBuyer).toEqual({ likely: "2026-12-27", days: 1, makesVessel: true });
    expect(buyerLostVessel(c)).toBe(true);
  });

  test("the same delay from a supplier the factory chose is the factory's", () => {
    const c = of(slipped("factory"))!;
    expect(c.causes[0]).toMatchObject({ side: "factory", days: 5 });
    expect([c.withoutBuyer, buyerLostVessel(c)]).toEqual([null, false]);
  });

  test("a promise moved twice is measured from the first date", () => {
    const c = of(promise(promise(start(), "p1", "2026-12-24", `${olive}-eta`), "p2", "2026-12-28", "p1"))!;
    expect(c.causes[0].days).toBe(5);
    expect(c.causes[0].facts[0].text).toContain("from Tue 22 Dec to Mon 28 Dec");
  });

  test("a promise brought forward is no one's delay", () => {
    const c = of(promise(start(), "p1", "2026-12-21", `${olive}-eta`));
    expect(c?.causes.some((x) => x.key.startsWith("buyer")) ?? false).toBe(false);
  });

  test("three colours from one mill are one delay", () => {
    const rows = slipped();
    const navy = rows.materialEvents.filter((e) => e.id !== "mat-po-2048-navy-in");
    const both: Rows = { ...rows, materialEvents: [...navy,
      { id: "n0", requirementId: "mat-po-2048-navy", kind: "commitment", qty: 9200, date: "2026-12-22", state: "confirmed", sourceType: "purchase_order", actorId: "nadia", recordedAt: "2026-12-09T15:00:00+06:00", supersedesId: null },
      { id: "n1", requirementId: "mat-po-2048-navy", kind: "commitment", qty: 9200, date: "2026-12-28", state: "confirmed", sourceType: "phone", actorId: "nadia", recordedAt: "2026-12-21T09:46:00+06:00", supersedesId: "n0" }] };
    const c = of(both)!;
    const mills = c.causes.filter((x) => x.key === "buyer:alba");
    expect(mills).toHaveLength(1);
    expect(mills[0].facts).toHaveLength(2);
    expect(mills[0].days).toBeGreaterThan(0);
  });

  test("a floor that would miss the vessel by itself leaves nothing to ask for", () => {
    const rows = slipped();
    /* Packing at a crawl: late with or without the fabric. */
    const slow: Rows = { ...rows, orderStages: rows.orderStages.map((s) => (s.orderId === PO && s.stage === "packing" ? { ...s, dailyPlan: 700 } : s)) };
    const c = of(slow)!;
    expect(c.withoutBuyer!.makesVessel).toBe(false);
    expect(buyerLostVessel(c)).toBe(false);
  });

  test("the days never add up to more than the order is late", () => {
    for (const side of ["buyer", "factory"] as const) {
      const c = of(slipped(side))!;
      expect(c.causes.reduce((n, x) => n + x.days, 0) + c.other).toBe(c.days);
    }
  });

  test("an order on time, or with no date, has no causes", () => {
    const rows = start();
    const early: Rows = { ...rows, orders: rows.orders.map((o) => (o.id === PO ? { ...o, exFactoryDate: "2027-01-20", shipCutoff: "2027-01-23" } : o)) };
    expect(of(early)).toBeNull();
    expect(of({ ...rows, materialEvents: rows.materialEvents.filter((e) => e.id !== `${olive}-eta`) })).toBeNull();
  });
});

test("an approval is late in working days, and one still waiting counts to today", () => {
  const row = (id: string, answerDue: string, answeredOn: string | null, supersedesId: string | null = null) => ({ id, orderId: PO, item: "Lab dip", sentOn: "2026-12-01", answerDue, answeredOn, recordedBy: "nadia", recordedAt: "2026-12-01T10:00:00+06:00", supersedesId });
  const rows = { ...start(), approvals: [row("a", "2026-12-10", null), row("b", "2026-12-10", "2026-12-13", "a"), row("c", "2026-12-19", null), row("d", "2026-12-24", null)] };
  /* Fri 11 Dec is off, so Thu 10 → Sun 13 is two working days. */
  expect(approvalsOf(rows, PO, DEMO_TODAY).map((a) => [a.id, a.lateDays])).toEqual([["b", 2], ["c", 2], ["d", 0]]);
});
