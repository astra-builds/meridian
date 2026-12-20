import { describe, expect, test } from "vitest";
import { withPast } from "../db/past.js";
import { buildSeed } from "../db/scenario.js";
import { DEMO_TODAY } from "./clock.js";
import { MOST_BUFFER, bufferOf, kept, protectFirst, shareDown, smallestBufferFirst, tryDisruption, type Disruption, type Loss } from "./disruption.js";
import { assess } from "./health.js";
import { buildOptions } from "./options.js";
import { projectFinish } from "./projection.js";
import type { Rows } from "./rows.js";

const rows = withPast(buildSeed());
const run = (event: Partial<Disruption>, r: Rows = rows, today = DEMO_TODAY) => tryDisruption(r, r.orders, today, { factoryId: null, loss: null, supplier: null, ...event });
const loss = (kind: Loss["kind"], amount: number, days: number): Loss => ({ kind, amount, days });
const lost = (t: ReturnType<typeof run>) => t.tried.filter((x) => x.outcome === "lost").map((x) => x.order.poNumber);
const one = (t: ReturnType<typeof run>, po: string) => t.tried.find((x) => x.order.poNumber === po)!;
const said = (t: ReturnType<typeof run>, po: string, label: string) => one(t, po).working.find((l) => l.label === label)?.text;

describe("the projection with an output level", () => {
  test("normal output changes nothing, for any order", () => {
    for (const o of rows.orders) expect(assess(rows, o, DEMO_TODAY, undefined, () => 1).projected).toEqual(assess(rows, o, DEMO_TODAY).projected);
    const same = run({ loss: loss("percent", 100, 10) });
    expect([lost(same), same.tried.every((t) => t.later === 0), same.total]).toEqual([[], true, 0]);
  });

  test("no output is the same as closed", () => {
    const shape = (t: ReturnType<typeof run>) => t.tried.map((x) => [x.order.poNumber, x.after.projected, x.outcome, x.cost.kind]);
    expect(shape(run({ loss: loss("percent", 0, 5) }))).toEqual(shape(run({ loss: loss("closed", 0, 5) })));
  });

  test("a day that is already off is not a lost day", () => {
    /* Two closed days from Thu 24 Dec are Thu and Sat: Friday is skipped, not counted. */
    const t = run({ loss: loss("closed", 0, 2) }, rows, "2026-12-24");
    expect(said(t, "PO-2109", "Supposed")).toContain("2 working days from Thu 24 Dec");
    expect(one(t, "PO-2048").after.input.output!("2026-12-26", "sewing")).toBe(0);
    expect(one(t, "PO-2048").after.input.output!("2026-12-27", "sewing")).toBe(1);
  });
});

describe("a loss across every order", () => {
  test("the sample: what five and ten closed days break", () => {
    expect(lost(run({ loss: loss("closed", 0, 3) }))).toEqual(["PO-2051"]);
    expect(lost(run({ loss: loss("closed", 0, 5) }))).toEqual(["PO-2048", "PO-2051"]);
    expect(lost(run({ loss: loss("closed", 0, 10) })).length).toBe(9);
  });

  test("half output at one factory touches only its orders", () => {
    const t = run({ factoryId: "dhk3", loss: loss("percent", 50, 10) });
    expect(lost(t)).toEqual(["PO-2048"]);
    expect([one(t, "PO-2048").after.projected.likely, one(t, "PO-2048").room]).toEqual(["2026-12-31", -2]);
    expect(t.tried.filter((x) => x.order.factoryId !== "dhk3").every((x) => x.later === 0)).toBe(true);
  });

  test("stopped lines slow sewing alone", () => {
    const t = run({ factoryId: "dhk3", loss: loss("lines", 2, 10) });
    const { output } = one(t, "PO-2048").after.input;
    expect([output!(DEMO_TODAY, "sewing"), output!(DEMO_TODAY, "packing")]).toEqual([0.75, 1]);
    expect(said(t, "PO-2048", "Changed")).toBe("sewing 2,640 → 1,980 pieces a day, for 10 working days.");
    /* More lines stopped than there are is none running, not fewer than none. */
    expect(one(run({ factoryId: "dhk3", loss: loss("lines", 20, 1) }), "PO-2048").after.input.output!(DEMO_TODAY, "sewing")).toBe(0);
  });

  test("a late supplier moves only the promises still to come, and overlaps a loss before it adds to it", () => {
    const late = run({ supplier: { id: "alba", days: 3 } });
    expect(lost(late)).toEqual(["PO-2048"]);
    expect(said(late, "PO-2048", "Changed")).toContain("arrives Sat 26 Dec, not Tue 22 Dec");
    const with3 = (n: number) => run({ factoryId: "dhk3", loss: loss("percent", 50, n), supplier: { id: "alba", days: 3 } });
    /* A short cut falls while the fabric is awaited, so it adds nothing; a long one does. */
    expect(one(with3(5), "PO-2048").later).toBe(one(late, "PO-2048").later);
    const both = with3(10);
    expect(one(both, "PO-2048").later!).toBeGreaterThan(one(late, "PO-2048").later!);
    expect(said(both, "PO-2048", "Supposed")).toMatch(/at 50% .*; Alba Fabrics 3 working days later/);
  });

  test("an order that was going to miss anyway is not blamed on the event or added to its cost", () => {
    const slipped: Rows = { ...rows, materialEvents: rows.materialEvents.map((e) => (e.id === "mat-po-2048-olive-eta" ? { ...e, date: "2026-12-28" } : e)) };
    const t = run({ factoryId: "dhk3", loss: loss("closed", 0, 2) }, slipped);
    expect([one(t, "PO-2048").outcome, lost(t), t.total]).toEqual(["already", [], 0]);
  });
});

describe("money", () => {
  const costs = (n: number) => run({ factoryId: "dhk3", loss: loss("closed", 0, n) });

  test("the first days are free, then the cost climbs", () => {
    expect([3, 4, 5, 6].map((n) => costs(n).total)).toEqual([0, 8000, 14400, 22080]);
  });

  test("it is the same figure the order's own options give", () => {
    const t = one(costs(4), "PO-2048");
    const split = buildOptions(rows, t.order, t.after, DEMO_TODAY).options.find((o) => o.id === "split")!;
    expect(t.cost).toMatchObject({ kind: "priced", amount: split.addedCost });
    expect(said(costs(4), "PO-2048", "Cost")).toBe(`Split the shipment: ${split.formula} = $8,000. Rates entered by Nadia, Wed 9 Dec.`);
    expect(said(costs(4), "PO-2048", "Still open")).toContain("Letter of credit allows partial shipment");
  });

  test("a missing rate is named and counted, never zero", () => {
    const t = run({ factoryId: "ctg2", loss: loss("closed", 0, 10) });
    expect(one(t, "PO-2066").cost).toEqual({ kind: "unpriced", missing: ["chargeable kg per piece", "air freight rate", "sea freight rate"] });
    expect(said(t, "PO-2066", "Cost")).toBe("Not priced. Missing: chargeable kg per piece, air freight rate, sea freight rate.");
    expect(t.unpriced).toBe(1);
    expect(t.priced + t.unpriced + t.waiting).toBe(lost(t).length);
    expect(t.total).toBe(t.tried.reduce((n, x) => n + (x.outcome === "lost" && x.cost.kind === "priced" ? x.cost.amount : 0), 0));
  });

  test("the working says what the result says", () => {
    for (const x of run({ loss: loss("percent", 40, 10) }).tried) {
      const after = x.working.find((l) => l.label === "After")!.text;
      expect(after.includes("is missed")).toBe(x.outcome !== "kept");
      expect(x.working.some((l) => l.label === "Cost")).toBe(x.cost.kind !== "none");
    }
  });
});

test("the buffer is working days the order can stop for, and one more misses", () => {
  const of = (po: string, r: Rows = rows) => {
    const order = r.orders.find((o) => o.poNumber === po)!;
    return bufferOf(assess(r, order, DEMO_TODAY), order, DEMO_TODAY);
  };
  expect([of("PO-2051"), of("PO-2048")]).toEqual([2, 3]);
  for (const t of run({}).tried) {
    const n = bufferOf(t.before, t.order, DEMO_TODAY)!;
    if (n === MOST_BUFFER) continue;
    const outcome = (k: number) => one(run({ factoryId: t.order.factoryId, loss: loss("closed", 0, k) }), t.order.poNumber).outcome;
    if (n) expect([t.order.poNumber, outcome(n)]).toEqual([t.order.poNumber, "kept"]);
    expect([t.order.poNumber, outcome(n + 1)]).toEqual([t.order.poNumber, "lost"]);
  }
  /* Missed already, or no date at all: there is no buffer to state. */
  expect(of("PO-2048", { ...rows, materialEvents: rows.materialEvents.filter((e) => e.id !== "mat-po-2048-olive-eta") })).toBeNull();
});

test("nothing it is given is changed", () => {
  const before = JSON.stringify(rows);
  run({ loss: loss("percent", 50, 10), supplier: { id: "alba", days: 4 } });
  expect(JSON.stringify(rows)).toBe(before);
});

describe("what to protect first", () => {
  const CUTS = [[60, 6], [60, 10], [50, 6], [50, 10], [50, 12], [40, 10], [50, 15], [30, 10]] as const;
  const open = (factoryId: string) => rows.orders.filter((o) => o.factoryId === factoryId).map((order) => ({ order, health: assess(rows, order, DEMO_TODAY) })).filter((x) => !x.health.closed);
  const protect = (factoryId: string, percent: number, n: number) => protectFirst(rows, rows.orders, DEMO_TODAY, { factoryId, loss: loss("percent", percent, n), supplier: null })!;
  const every = <T,>(list: T[]): T[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => every([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])));

  /* Every priority list there is: 720, 120, 120 and 24 of them, under eight cuts each.
     It shows the rule misses as few orders as the best of those lists on this sample.
     It says nothing of cost, of mixed splits, or of any other factory. */
  test("misses no more orders than the best priority list in 32 sample scenarios", () => {
    let runs = 0;
    const scenarios: { equal: number; rule: number; best: number }[] = [];
    for (const factoryId of ["dhk3", "gzp1", "ctg2", "nar4"]) {
      const list = open(factoryId);
      const lists = every(list);
      for (const [percent, n] of CUTS) {
        const cut = loss("percent", percent, n);
        const dates: string[] = [];
        for (let day = list[0].health.input.calendar.nextWorkingDay(DEMO_TODAY); dates.length < n; day = list[0].health.input.calendar.addWorkingDays(day, 1)) dates.push(day);
        const index = new Map(dates.map((d, i) => [d, i]));
        const missed = (parts: ReturnType<typeof shareDown> | null) =>
          list.filter(({ order, health }) => {
            const own = parts?.get(order.id);
            const finish = projectFinish({ ...health.input, output: (date) => (index.has(date) ? (own?.[index.get(date)!] ?? percent / 100) : 1) });
            return !finish || finish > order.shipCutoff;
          }).length;
        const best = Math.min(...lists.map((sequence) => (runs++, missed(shareDown(rows, sequence, DEMO_TODAY, factoryId, cut)))));
        scenarios.push({ equal: missed(null), rule: missed(shareDown(rows, smallestBufferFirst(list, DEMO_TODAY), DEMO_TODAY, factoryId, cut)), best });
      }
    }
    expect([scenarios.length, runs]).toEqual([32, 7872]);
    expect(scenarios.every((s) => s.rule === s.best)).toBe(true);
    /* Most of them prove little: no order is missed either way. */
    expect([scenarios.filter((s) => !s.equal).length, scenarios.filter((s) => s.rule < s.equal).length, scenarios.filter((s) => s.equal && s.rule === s.equal).length]).toEqual([17, 13, 2]);
  }, 60_000);

  test("Dhaka at half output: no order is missed, and others wait for it", () => {
    const { equal, first, sequence } = protect("dhk3", 50, 10);
    expect([lost(equal), lost(first)]).toEqual([["PO-2048"], []]);
    expect(sequence[0]).toMatchObject({ order: { poNumber: "PO-2048" }, buffer: 3, part: 1 });
    const later = (po: string) => one(first, po).later;
    expect([later("PO-2048"), later("PO-2070"), later("PO-2085")]).toEqual([0, 6, 9]);
  });

  test("Gazipur at half output for longer: the miss moves to another order, and that is shown", () => {
    const { equal, first } = protect("gzp1", 50, 12);
    expect([lost(equal), lost(first)]).toEqual([["PO-2051"], ["PO-2063"]]);
  });

  test("no more output is shared out than there is", () => {
    for (const [percent, n] of CUTS) {
      const list = smallestBufferFirst(open("dhk3"), DEMO_TODAY);
      const parts = shareDown(rows, list, DEMO_TODAY, "dhk3", loss("percent", percent, n));
      const normal = list.reduce((sum, x) => sum + x.health.input.rates.sewing, 0);
      /* On the first day every one of them is at work. */
      const used = list.reduce((sum, x) => sum + parts.get(x.order.id)![0]! * x.health.input.rates.sewing, 0);
      expect(used).toBeCloseTo((normal * percent) / 100);
      for (const own of parts.values()) expect(own.every((p) => p === null || (p >= 0 && p <= 1))).toBe(true);
    }
  });

  test("there is nothing to share out with every factory, a closed one, or normal output", () => {
    const none = (factoryId: string | null, l: Loss | null) => protectFirst(rows, rows.orders, DEMO_TODAY, { factoryId, loss: l, supplier: null });
    expect([none(null, loss("percent", 50, 5)), none("dhk3", loss("closed", 0, 5)), none("dhk3", loss("percent", 100, 5)), none("dhk3", null)]).toEqual([null, null, null, null]);
    expect(kept(rows, "dhk3", loss("lines", 2, 5))).toEqual({ share: 0.75, stages: ["sewing"] });
    expect(none("dhk3", loss("lines", 4, 10))).not.toBeNull();
  });

  test("an order that misses already goes last, not first", () => {
    const slipped: Rows = { ...rows, materialEvents: rows.materialEvents.map((e) => (e.id === "mat-po-2048-olive-eta" ? { ...e, date: "2026-12-28" } : e)) };
    const p = protectFirst(slipped, slipped.orders, DEMO_TODAY, { factoryId: "dhk3", loss: loss("percent", 50, 5), supplier: null })!;
    expect(p.sequence.at(-1)).toMatchObject({ order: { poNumber: "PO-2048" }, buffer: null });
  });
});
