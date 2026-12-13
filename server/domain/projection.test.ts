/* Rules about the projection itself, with made-up numbers and no seed. */
import { expect, test } from "vitest";
import { addDays, makeCalendar } from "./calendar.js";
import { projectFinish, type ProjectionInput } from "./projection.js";

const from = (d: string) => ({ cutting: d, sewing: d, finishing: d, packing: d });
const base: ProjectionInput = {
  calendar: makeCalendar(["2026-12-16"]),
  today: "2026-12-21",
  starts: from("2026-12-21"),
  remaining: { cutting: 500, sewing: 800, finishing: 900, packing: 1000 },
  rates: { cutting: 200, sewing: 200, finishing: 300, packing: 250 },
  holds: { cutting: { now: 100, eta: "2026-12-22" }, sewing: { now: 800, eta: null }, finishing: { now: 900, eta: null }, packing: { now: 1000, eta: null } },
};
const fabric = (eta: string | null) => ({ ...base.holds, cutting: { now: 100, eta } });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const inOrder = (dates: (string | null)[]) => expect(dates).toEqual([...dates].sort());

test("a later fabric date never finishes the order earlier", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, holds: fabric(addDays("2026-12-22", n)) })));
});

test("more work left never finishes the order earlier", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, remaining: { ...base.remaining, sewing: 800 + n * 100 } })));
});

test("a faster line never finishes the order later", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, rates: { ...base.rates, sewing: 1000 - n * 40 } })));
});

test("missing fabric with no promised date gives no date at all", () => {
  expect(projectFinish({ ...base, holds: fabric(null) })).toBeNull();
});

test("a finish never falls on a Friday or a holiday", () => {
  for (const n of range(30)) {
    const finish = projectFinish({ ...base, today: addDays("2026-12-10", n), starts: from(addDays("2026-12-10", n)), holds: fabric(addDays("2026-12-10", n)) })!;
    expect(new Date(`${finish}T00:00:00Z`).getUTCDay()).not.toBe(5);
    expect(finish).not.toBe("2026-12-16");
  }
});

test("late trims hold sewing back, not cutting", () => {
  const trims = { ...base.holds, cutting: { now: 500, eta: null }, sewing: { now: 0, eta: "2027-01-20" } };
  const onTime = projectFinish({ ...base, holds: { ...trims, sewing: { now: 800, eta: null } } })!;
  const late = projectFinish({ ...base, holds: trims })!;
  expect(late > onTime && late > "2027-01-20").toBe(true);
  /* Nothing left to sew: the trims no longer matter. */
  expect(projectFinish({ ...base, holds: trims, remaining: { ...base.remaining, sewing: 0 } })! <= onTime).toBe(true);
});

test("a later planned start never finishes the order earlier", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, starts: { ...base.starts, sewing: addDays("2026-12-21", n * 2) } })));
});
