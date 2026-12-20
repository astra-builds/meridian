import { expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { makeCalendar } from "./calendar.js";
import { DEMO_TODAY } from "./clock.js";
import { assess } from "./health.js";
import { coverage } from "./materials.js";
import { stageProgress } from "./progress.js";
import type { Rows } from "./rows.js";

const { addWorkingDays, isWorkingDay, nextWorkingDay } = makeCalendar(["2026-12-16"]);

test("Fridays and Victory Day are not working days", () => {
  expect(isWorkingDay("2026-12-18")).toBe(false);
  expect(isWorkingDay("2026-12-16")).toBe(false);
  expect(nextWorkingDay("2026-12-25")).toBe("2026-12-26");
  expect(addWorkingDays("2026-12-19", -2)).toBe("2026-12-15");
});

test("a corrected report is not counted twice", () => {
  const reports = [
    { id: "a", stage: "sewing" as const, good: 18500, correctsId: null },
    { id: "b", stage: "sewing" as const, good: 1850, correctsId: "a" },
  ];
  expect(stageProgress([{ stage: "sewing", targetQty: 18500 }], reports)[0]).toMatchObject({ good: 1850, pct: 10 });
});

const promise = (date: string) => [{ id: "c", kind: "commitment" as const, qty: 40, date, state: "confirmed" as const, supersedesId: null }];

test("a later promise never reduces the shortfall", () => {
  const short = ["2026-12-20", "2026-12-22", "2026-12-24"].map((d) => coverage(40, "2026-12-22", promise(d)).shortByNeedBy);
  expect(short).toEqual([0, 0, 40]);
});

test("a promise is not stock", () => {
  expect(coverage(40, "2026-12-22", promise("2026-12-20")).received).toBe(0);
});

test("a sewing report of nothing slows the estimate and never wipes it out", () => {
  const rows = buildSeed();
  const none = (orderId: string, lineId: string, only = false): Rows => ({
    ...rows,
    productionReports: [...rows.productionReports.filter((r) => !(only && r.orderId === orderId && r.stage === "sewing")), { id: "zero", orderId, stage: "sewing", lineId, reportDate: DEMO_TODAY, good: 0, reject: 0, rework: 0, downtimeMin: 0, note: null, reportedBy: "jahid", reportedAt: `${DEMO_TODAY}T18:00:00+06:00`, unusualReason: null, correctsId: null, correctionReason: null }],
  });
  const of = (r: Rows, id: string) => assess(r, r.orders.find((o) => o.id === id)!, DEMO_TODAY);
  const one = of(none("po-2048", "dhk3-L7"), "po-2048");
  expect(one.input.rates.sewing).toBe(1760);
  expect(one.projected.worst! >= one.projected.likely!).toBe(true);
  /* Its only report is nothing: the plan stands in, and the screen says so. */
  const all = of(none("po-2063", "gzp1-L1", true), "po-2063");
  expect([all.projected.likely !== null, all.input.rates.sewing]).toEqual([true, 3000]);
  expect(all.assumptions.join(" ")).toContain("Sewing made nothing on its last reported days, so its planned 3,000 a day is used.");
});
