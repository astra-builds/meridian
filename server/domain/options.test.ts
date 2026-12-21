import { expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { makeCalendar } from "./calendar.js";
import { draftEmail, emailText } from "./email.js";
import { assess } from "./health.js";
import { belowAir, buildOptions } from "./options.js";
import { checkReport } from "./report.js";
import type { Rows } from "./rows.js";

const TODAY = "2026-12-21";
const story = () => {
  const rows = buildSeed();
  return { rows, order: rows.orders.find((o) => o.id === "po-2048")! };
};
const slip = (rows: Rows, date: string) =>
  rows.materialEvents.push({ id: `slip-${date}`, requirementId: "mat-po-2048-olive", kind: "commitment", qty: 4000, date, state: "confirmed", sourceType: "phone", recordedAt: `${TODAY}T09:43:00+06:00`, supersedesId: "mat-po-2048-olive-eta" });
const condition = (rows: Rows, kind: "lc_partial_shipment" | "packing_split", state: "confirmed" | "not_allowed") =>
  rows.conditions.push({ id: `c-${kind}`, orderId: "po-2048", kind, state, recordedBy: "nadia", recordedAt: `${TODAY}T10:00:00+06:00` });
const confirm = (rows: Rows) =>
  [["Olive", 6250], ["Navy", 5750], ["Black", 3500]].forEach(([colour, qty]) =>
    rows.dispatchConfirmations.push({ id: `d-${colour}`, orderId: "po-2048", colour: colour as string, qty: qty as number, confirmedBy: "jahid", confirmedAt: `${TODAY}T10:05:00+06:00` }),
  );
const options = (rows: Rows) => {
  const order = rows.orders.find((o) => o.id === "po-2048")!;
  const result = buildOptions(rows, order, assess(rows, order, TODAY), TODAY);
  return { ...result, of: (id: string) => result.options.find((o) => o.id === id)! };
};

test("before the slip PO-2048 is on Watch and needs no decision", () => {
  const { rows, order } = story();
  const health = assess(rows, order, TODAY);
  expect([health.severity, health.projected.likely]).toEqual(["watch", "2026-12-27"]);
  expect(buildOptions(rows, order, health, TODAY).needed).toBe(false);
});

test("overtime is costed when longer days can still make the vessel", () => {
  const { rows, order } = story();
  /* Packing at 1,400 a day misses the cut-off; at 10 hours instead of 8 it makes it. */
  rows.orderStages.find((s) => s.orderId === "po-2048" && s.stage === "packing")!.dailyPlan = 1400;
  const overtime = buildOptions(rows, order, assess(rows, order, TODAY), TODAY).options.find((o) => o.id === "overtime")!;
  /* 2 extra hours × 3 sewing lines × 7 working days × $25 */
  expect([overtime.status, overtime.addedCost]).toEqual(["available", 2 * 3 * 7 * 25]);
});

test("an order that cannot be calculated is never shown as on track", () => {
  const { rows, order } = story();
  rows.figures = rows.figures.filter((f) => f.name !== "fabric_per_piece");
  const health = assess(rows, order, TODAY);
  expect(health.severity).toBe("at_risk");
  expect(health.problem).toMatch(/cannot be calculated/);
  expect(buildOptions(rows, order, health, TODAY).needed).toBe(false);
});

test("a later fabric date never brings the projected date earlier", () => {
  const dates = ["2026-12-22", "2026-12-24", "2026-12-28", "2027-01-04"].map((date) => {
    const { rows, order } = story();
    slip(rows, date);
    return assess(rows, order, TODAY).projected.likely!;
  });
  expect(dates).toEqual([...dates].sort());
});

test("the four options match hand calculations", () => {
  const { rows } = story();
  slip(rows, "2026-12-28");
  confirm(rows);
  condition(rows, "lc_partial_shipment", "confirmed");
  condition(rows, "packing_split", "confirmed");
  const o = options(rows);
  expect(o.of("overtime").status).toBe("not_possible");
  expect(o.of("air").addedCost).toBe(18000 * 0.8 * 4);
  expect([o.of("air").flown?.kg, o.of("split").flown?.kg, o.of("next_vessel").flown?.kg]).toEqual([14400, 2000, 0]);
  expect(o.of("split").departures.map((d) => d.qty)).toEqual([15500, 2500]);
  expect([o.of("split").addedCost, o.of("split").status]).toEqual([8000, "to_propose"]);
  expect(o.of("next_vessel").breakEven.map((b) => [b.against, Number(b.pct.toFixed(1))])).toEqual([["air", 26.7], ["split", 3.7]]);
  expect(o.lowestCost).toEqual(["split"]);
});

test("a split cannot be chosen without the floor and the conditions, and a refusal rules it out", () => {
  const { rows } = story();
  slip(rows, "2026-12-28");
  expect([options(rows).of("split").status, options(rows).of("split").estimate]).toEqual(["conditional", true]);
  condition(rows, "lc_partial_shipment", "not_allowed");
  expect(options(rows).of("split").status).toBe("not_possible");
});

test("a typo is blocked, an unusual figure needs a reason, and a second entry is a correction", () => {
  const { rows, order } = story();
  const draft = { stage: "packing" as const, lineId: "dhk3-packing", reportDate: TODAY, good: 18500, reject: 0, rework: 0, downtimeMin: 0 };
  expect(checkReport(rows, order, draft, TODAY).errors[0]).toMatch(/above the order's 18,000/);
  expect(checkReport(rows, order, { ...draft, good: 1850 }, TODAY)).toMatchObject({ errors: [], warnings: [], duplicate: null });
  const line7 = { ...draft, stage: "sewing" as const, lineId: "dhk3-L7", reportDate: "2026-12-20", good: 1400 };
  const checked = checkReport(rows, order, line7, TODAY);
  expect(checked.warnings[0]).toMatch(/times the recent average/);
  expect(checked.duplicate).not.toBeNull();
});

test("the buyer email never carries a cost, a rate or FOB, and is a request until the buyer agrees", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);
  const split = options(rows).of("split");
  const email = draftEmail({ order, buyer: "Northgate Apparel", sender: "Nadia", needsBuyer: true, departures: split.departures, buyerAgreed: false });
  expect(email.kind).toBe("request");
  expect(emailText(email)).not.toMatch(/\$|FOB|rate|cost|8,000|57,600/i);
  expect(email.opening).not.toMatch(/\d/);
});

test("air after the agreed date is late, and waits for the buyer's yes", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  const air = options(rows).of("air");
  expect([air.status, air.late]).toEqual(["to_propose", { days: 6, since: "2026-12-26", sailing: false }]);
  /* The next vessel is measured against the booked sailing. */
  expect(options(rows).of("next_vessel").late).toMatchObject({ since: "2026-12-31", sailing: true });
  const email = draftEmail({ order, buyer: "Northgate Apparel", sender: "Nadia", needsBuyer: true, departures: air.departures, late: air.late, buyerAgreed: false });
  expect(emailText(email)).toContain("This is later than agreed: the last pieces leave 6 working days after Sat 26 Dec (estimated)");
});

test("the date the missing fabric must arrive by is the last one that still makes the vessel", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  const olive = assess(rows, order, TODAY).materials.find((m) => m.colour === "Olive" && m.canMake !== null)!;
  const by = olive.arriveBy!;
  expect(by.cutoff).toBe("2026-12-29");
  /* Promised exactly then, the order makes the cut-off; a working day later, it does not. */
  const projectedIf = (date: string) => {
    const again = story();
    slip(again.rows, date);
    return assess(again.rows, again.order, TODAY).projected.likely!;
  };
  expect(projectedIf(by.date!) <= by.cutoff).toBe(true);
  expect(projectedIf(makeCalendar(rows.holidays.map((h) => h.date)).addWorkingDays(by.date!, 1)) > by.cutoff).toBe(true);
});

test("the split adds $49,600 less than flying everything; waiting is never called a saving", () => {
  const rows = buildSeed();
  const moved = { ...rows, materialEvents: [...rows.materialEvents, { id: "p1", requirementId: "mat-po-2048-olive", kind: "commitment" as const, qty: 4000, date: "2026-12-28", state: "confirmed" as const, sourceType: "phone", actorId: "nadia", recordedAt: "2026-12-21T09:45:00+06:00", supersedesId: "mat-po-2048-olive-eta" }] };
  const order = moved.orders.find((o) => o.poNumber === "PO-2048")!;
  const { options } = buildOptions(moved, order, assess(moved, order, "2026-12-21"), "2026-12-21");
  const of = (id: string) => belowAir(options, options.find((o) => o.id === id)!);
  expect(of("split")).toEqual({ amount: 49600, pct: (49600 / 57600) * 100, air: 57600 });
  expect([of("air"), of("next_vessel"), of("overtime")]).toEqual([null, null, null]);
});
