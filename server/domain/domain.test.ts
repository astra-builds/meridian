import { expect, test } from "vitest";
import { makeCalendar } from "./calendar.js";
import { coverage } from "./materials.js";
import { stageProgress } from "./progress.js";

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
