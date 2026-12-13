/* Rules about the projection itself, with made-up numbers and no seed. */
import { expect, test } from "vitest";
import { addDays } from "./calendar.js";
import { projectFinish, type ProjectionInput } from "./projection.js";

const base: ProjectionInput = {
  today: "2026-12-21",
  remaining: { cutting: 500, sewing: 800, finishing: 900, packing: 1000 },
  rates: { cutting: 200, sewing: 200, finishing: 300, packing: 250 },
  cuttableNow: 100,
  fabricEta: "2026-12-22",
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const inOrder = (dates: (string | null)[]) => expect(dates).toEqual([...dates].sort());

test("a later fabric date never finishes the order earlier", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, fabricEta: addDays("2026-12-22", n) })));
});

test("more work left never finishes the order earlier", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, remaining: { ...base.remaining, sewing: 800 + n * 100 } })));
});

test("a faster line never finishes the order later", () => {
  inOrder(range(20).map((n) => projectFinish({ ...base, rates: { ...base.rates, sewing: 1000 - n * 40 } })));
});

test("missing fabric with no promised date gives no date at all", () => {
  expect(projectFinish({ ...base, fabricEta: null })).toBeNull();
});

test("a finish never falls on a Friday or a holiday", () => {
  for (const n of range(30)) {
    const finish = projectFinish({ ...base, today: addDays("2026-12-10", n), fabricEta: addDays("2026-12-10", n) })!;
    expect(new Date(`${finish}T00:00:00Z`).getUTCDay()).not.toBe(5);
    expect(finish).not.toBe("2026-12-16");
  }
});
