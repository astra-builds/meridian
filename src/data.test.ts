/* The story page draws from fixtures so a visitor never waits for the product.
   These hold its figures to what the product works out from the same sample. */
import { expect, test } from "vitest";
import { withPast } from "../server/db/past.js";
import { buildSeed } from "../server/db/scenario.js";
import { analyticsOf } from "../server/domain/analytics.js";
import { calendarOf } from "../server/domain/calendar.js";
import { checkOrder, loadOf } from "../server/domain/capacity.js";
import { causesOf } from "../server/domain/causes.js";
import { DEMO_TODAY } from "../server/domain/clock.js";
import { dayName } from "../server/domain/format.js";
import { protectFirst, tryDisruption } from "../server/domain/disruption.js";
import { assess } from "../server/domain/health.js";
import { inWages } from "../server/domain/wages.js";
import { CHECKS, CHECK_QTY, CLIFF, LATE, ORDERS, PO, PROTECT, SHIPMENTS, WHOSE } from "./data";

const rows = withPast(buildSeed());

test("the orders are the sample's", () => {
  for (const o of ORDERS) {
    const order = rows.orders.find((r) => r.poNumber === o.id)!;
    expect([o.id, o.qty, o.exf, ...o.stages]).toEqual([o.id, order.qty, dayName(order.exFactoryDate), ...assess(rows, order, DEMO_TODAY).stages.map((s) => Math.round((s.good / s.target) * 100))]);
  }
});

test("what contributed, once the supplier's date moves", () => {
  const moved = { ...rows, materialEvents: [...rows.materialEvents, { id: "p1", requirementId: "mat-po-2048-olive", kind: "commitment" as const, qty: 4000, date: "2026-12-28", state: "confirmed" as const, sourceType: "phone", actorId: "nadia", recordedAt: "2026-12-21T09:45:00+06:00", supersedesId: "mat-po-2048-olive-eta" }] };
  const c = causesOf(moved, moved.orders.find((o) => o.poNumber === PO.id)!, DEMO_TODAY)!;
  const days = (side: string) => c.causes.filter((x) => x.side === side).reduce((sum, x) => sum + x.days!, 0);
  expect([c.days, dayName(c.likely), days("buyer"), days("factory"), c.other]).toEqual([PO.slip, PO.exfProj, WHOSE.buyer, WHOSE.floor, WHOSE.other]);
  expect([dayName(c.withoutBuyer!.likely), c.withoutBuyer!.makesVessel]).toEqual([WHOSE.without, true]);
});

test("can we take it", () => {
  const load = loadOf(rows, "dhk3", DEMO_TODAY);
  const verdicts = { risk: "over_limit", warn: "overtime", ok: "normal" };
  ["2027-01-11", "2027-01-13", "2027-01-20"].forEach((exFactory, i) => {
    const a = checkOrder(load, calendarOf(rows), { qty: CHECK_QTY, perLine: 1000, from: "2027-01-02", exFactory })!;
    expect([CHECKS[i].date, verdicts[CHECKS[i].status]]).toEqual([dayName(exFactory), a.verdict]);
    expect(CHECKS[i].weeks).toEqual(a.weeks.map((w) => ({ start: dayName(w.start).slice(4), before: Math.round(w.before * 100), after: Math.round(w.after * 100) })));
  });
});

test("what late orders cost", () => {
  const a = analyticsOf(rows, rows, "manager", "dhk3", DEMO_TODAY);
  const sum = (f: (o: NonNullable<typeof a.late>[number]) => number) => a.late!.reduce((total, o) => total + f(o), 0);
  const total = sum((o) => o.cost);
  const buyer = (f: (o: NonNullable<typeof a.late>[number]) => number) => sum((o) => (o.side === "buyer" ? f(o) : 0));
  expect(LATE).toEqual({
    shipped: a.shipped,
    rescued: a.rescued,
    total,
    factory: sum((o) => (o.side === "factory" ? o.cost : 0)),
    agreed: buyer((o) => o.paid ?? 0),
    refused: buyer((o) => (o.asked === null ? 0 : o.cost - (o.paid ?? 0))),
    neverRaised: buyer((o) => (o.asked === null ? o.cost : 0)),
    wages: inWages(total),
  });
});

test("what if: the cost of lost days, and what to protect first", () => {
  const order = rows.orders.find((o) => o.poNumber === PO.id)!;
  const closed = (days: number) => tryDisruption(rows, [order], DEMO_TODAY, { factoryId: "dhk3", loss: { kind: "closed", amount: 0, days }, supplier: null });
  expect(CLIFF.map((_, i) => closed(i + 1).total)).toEqual([...CLIFF]);
  /* The page says it is a split by then. */
  expect(CLIFF.every((cost, i) => !cost || (closed(i + 1).tried[0].cost as { option?: { id: string } }).option?.id === "split")).toBe(true);
  const { equal, first, sequence } = protectFirst(rows, rows.orders, DEMO_TODAY, { factoryId: "dhk3", loss: { kind: "percent", amount: 50, days: 10 }, supplier: null })!;
  const later = (t: typeof equal, id: string) => t.tried.find((x) => x.order.id === id)!.later;
  expect(sequence.map(({ order: o, buffer }) => ({ po: o.poNumber, buffer, equal: later(equal, o.id), first: later(first, o.id) }))).toEqual([...PROTECT]);
  expect([equal, first].map((t) => t.tried.filter((x) => x.outcome === "lost").length)).toEqual([PROTECT.filter((p) => p.equal > p.buffer).length, PROTECT.filter((p) => p.first > p.buffer).length]);
  /* The page marks an order red when it would finish later than its buffer; that must be exactly the orders that miss. */
  for (const t of [equal, first]) for (const x of t.tried) expect([x.order.poNumber, x.outcome === "lost"]).toEqual([x.order.poNumber, (t === first ? PROTECT.find((p) => p.po === x.order.poNumber)!.first : PROTECT.find((p) => p.po === x.order.poNumber)!.equal) > PROTECT.find((p) => p.po === x.order.poNumber)!.buffer]);
});

test("the shipments are the sample's", () => {
  for (const s of SHIPMENTS) {
    const order = rows.orders.find((o) => o.poNumber === s.po)!;
    const booked = rows.shipments.find((x) => x.orderId === order.id)!;
    expect([s.po, s.exf, s.cutoff, s.etd]).toEqual([s.po, dayName(order.exFactoryDate), dayName(order.shipCutoff), dayName(booked.etd)]);
  }
});
