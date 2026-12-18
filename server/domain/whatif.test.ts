import { expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { assess } from "./health.js";
import { buildOptions } from "./options.js";
import type { Rows } from "./rows.js";
import { simulateWhatIf, whatIfBaseline, whatIfBounds } from "./whatif.js";

const TODAY = "2026-12-21";

const story = (poId = "po-2048") => {
  const rows = buildSeed();
  return { rows, order: rows.orders.find((o) => o.id === poId)! };
};

const slip = (rows: Rows, date: string) =>
  rows.materialEvents.push({
    id: `slip-${date}`,
    requirementId: "mat-po-2048-olive",
    kind: "commitment",
    qty: 4000,
    date,
    state: "confirmed",
    sourceType: "phone",
    recordedAt: `${TODAY}T09:43:00+06:00`,
    supersedesId: "mat-po-2048-olive-eta",
  });

const confirm = (rows: Rows) =>
  [
    ["Olive", 6250],
    ["Navy", 5750],
    ["Black", 3500],
  ].forEach(([colour, qty]) =>
    rows.dispatchConfirmations.push({
      id: `d-${colour}`,
      orderId: "po-2048",
      colour: colour as string,
      qty: qty as number,
      confirmedBy: "jahid",
      confirmedAt: `${TODAY}T10:05:00+06:00`,
    }),
  );

const opt = (res: ReturnType<typeof simulateWhatIf>, id: string) => res.options.options.find((o) => o.id === id)!;

test("empty overrides return active=false and match recorded assess + buildOptions", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  const expectedHealth = assess(rows, order, TODAY);
  const expectedOptions = buildOptions(rows, order, expectedHealth, TODAY);

  const sim = simulateWhatIf(rows, order, TODAY, {});
  expect(sim.active).toBe(false);
  expect(sim.health.projected).toEqual(expectedHealth.projected);
  expect(sim.options).toEqual(expectedOptions);
});

test("simulateWhatIf never mutates input rows across all levers", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  const before = structuredClone(rows);

  const sim = simulateWhatIf(rows, order, TODAY, {
    airRatePerKg: 6.5,
    fobPerPiece: 15,
    splitReadyQty: 12000,
    materialEta: "2026-12-29",
    sewingDailyPace: 2200,
    packingDailyPace: 1800,
  });

  expect(sim.active).toBe(true);
  expect(rows).toEqual(before);
});

test("air freight rate lever recalculates air, split and break-even costs", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);

  const sim = simulateWhatIf(rows, order, TODAY, { airRatePerKg: 6.5 });
  expect(sim.active).toBe(true);
  /* 18,000 × 0.8 × (6.5 − 0.5) = 86,400; split 2,500 × 0.8 × 6 = 12,000 */
  expect(opt(sim, "air").addedCost).toBe(86400);
  expect(opt(sim, "split").addedCost).toBe(12000);
  expect(opt(sim, "next_vessel").breakEven.map((b) => [b.against, Number(b.pct.toFixed(1))])).toEqual([
    ["air", 40.0],
    ["split", 5.6],
  ]);
});

test("air freight rate lever also works when no air rate was previously entered", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  rows.figures = rows.figures.filter((f) => f.name !== "air_rate_per_kg");

  const recorded = buildOptions(rows, order, assess(rows, order, TODAY), TODAY);
  expect(recorded.options.find((o) => o.id === "air")!.addedCost).toBeNull();

  const sim = simulateWhatIf(rows, order, TODAY, { airRatePerKg: 5.5 });
  expect(opt(sim, "air").addedCost).toBe(18000 * 0.8 * (5.5 - 0.5));
});

test("FOB price lever recalculates next-vessel break-even discounts and handles zero safely", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);

  const doubled = simulateWhatIf(rows, order, TODAY, { fobPerPiece: 24 });
  expect(opt(doubled, "next_vessel").breakEven.map((b) => [b.against, Number(b.pct.toFixed(1))])).toEqual([
    ["air", 13.3],
    ["split", 1.9],
  ]);

  const zero = simulateWhatIf(rows, order, TODAY, { fobPerPiece: 0 });
  expect(zero.active).toBe(false);
});

test("split ready pieces lever adjusts split departures, costs, and preserves estimate flag", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);

  const sim = simulateWhatIf(rows, order, TODAY, { splitReadyQty: 10000 });
  expect(sim.active).toBe(true);
  const split = opt(sim, "split");
  expect(split.departures.map((d) => d.qty)).toEqual([10000, 8000]);
  /* 8,000 × 0.8 × (4.5 − 0.5) = 25,600 */
  expect(split.addedCost).toBe(25600);
  /* Simulated split quantities are never presented as floor-confirmed. */
  expect(split.estimate).toBe(true);

  const noneReady = simulateWhatIf(rows, order, TODAY, { splitReadyQty: 0 });
  expect(noneReady.active).toBe(false);

  /* Above fabric/packing cap (15,500): rejected cleanly without silent clamping. */
  const overCap = simulateWhatIf(rows, order, TODAY, { splitReadyQty: 17000 });
  expect(overCap.active).toBe(false);

  /* At the exact fabric/packing cap (15,500): accepted cleanly with estimate flag. */
  const atCap = simulateWhatIf(rows, order, TODAY, { splitReadyQty: 15500 });
  expect(atCap.active).toBe(true);
  const atCapSplit = opt(atCap, "split");
  expect(atCapSplit.departures.map((d) => d.qty)).toEqual([15500, 2500]);
  expect(atCapSplit.estimate).toBe(true);
});

test("split ready pieces is a safe no-op on orders without recorded colours", () => {
  const { rows, order } = story("po-2051");
  const sim = simulateWhatIf(rows, order, TODAY, { splitReadyQty: 5000 });
  expect(sim.active).toBe(false);
  expect(sim.baseline.canSplit).toBe(false);
});

test("material arrival date lever can recover an at-risk order or push a watch order into risk", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  expect(buildOptions(rows, order, assess(rows, order, TODAY), TODAY).needed).toBe(true);

  /* Pulling arrival back to 22 Dec recovers the order for the booked vessel. */
  const recovered = simulateWhatIf(rows, order, TODAY, { materialEta: "2026-12-22" });
  expect(recovered.active).toBe(true);
  expect(recovered.health.missesVessel).toBe(false);
  expect(recovered.options.needed).toBe(false);
  expect(recovered.health.projected.likely).toBe("2026-12-27");

  /* Starting from unslipped PO-2048, pushing arrival to 28 Dec opens all 4 options. */
  const fresh = story();
  expect(buildOptions(fresh.rows, fresh.order, assess(fresh.rows, fresh.order, TODAY), TODAY).needed).toBe(false);
  const delayed = simulateWhatIf(fresh.rows, fresh.order, TODAY, { materialEta: "2026-12-28" });
  expect(delayed.active).toBe(true);
  expect(delayed.health.missesVessel).toBe(true);
  expect(delayed.options.needed).toBe(true);
  expect(delayed.options.options).toHaveLength(4);
});

test("material arrival date handles unpromised materials, multiple commitments, Friday dates, and invalid dates", () => {
  /* Unpromised waiting material (no commitments at all). */
  const { rows, order } = story();
  rows.materialEvents = rows.materialEvents.filter((e) => e.id !== "mat-po-2048-olive-eta");
  expect(assess(rows, order, TODAY).projected.likely).toBeNull();
  const withSimPromise = simulateWhatIf(rows, order, TODAY, { materialEta: "2026-12-28" });
  expect(withSimPromise.active).toBe(true);
  const slipped = story();
  slip(slipped.rows, "2026-12-28");
  expect(withSimPromise.health.projected.likely).toBe(assess(slipped.rows, slipped.order, TODAY).projected.likely);

  /* Multiple active commitments on the same requirement do not double-count. */
  const multi = story();
  multi.rows.materialEvents = multi.rows.materialEvents.filter((e) => e.id !== "mat-po-2048-olive-eta");
  multi.rows.materialEvents.push(
    { id: "c1", requirementId: "mat-po-2048-olive", kind: "commitment", qty: 2000, date: "2026-12-24", state: "confirmed", sourceType: "phone", recordedAt: `${TODAY}T09:00:00+06:00` },
    { id: "c2", requirementId: "mat-po-2048-olive", kind: "commitment", qty: 2000, date: "2026-12-30", state: "confirmed", sourceType: "phone", recordedAt: `${TODAY}T09:05:00+06:00` },
  );
  const pulled = simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "2026-12-22" });
  expect(pulled.health.missesVessel).toBe(false);

  /* Friday arrival (2026-12-25) advances cleanly via calendar. */
  const friday = simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "2026-12-25" });
  expect(friday.health.projected.likely).toBeTruthy();

  /* Invalid, past, and far-future date strings are ignored cleanly without hanging. */
  expect(simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "2026-02-31" }).active).toBe(false);
  expect(simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "bad" }).active).toBe(false);
  expect(simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "2026-12-20" }).active).toBe(false);
  expect(simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "0002-12-28" }).active).toBe(false);
  expect(simulateWhatIf(multi.rows, multi.order, TODAY, { materialEta: "9999-12-31" }).active).toBe(false);

  /* Order with all materials received ignores materialEta cleanly. */
  const allIn = story("po-2051");
  expect(simulateWhatIf(allIn.rows, allIn.order, TODAY, { materialEta: "2026-12-28" }).active).toBe(false);
});

test("daily packing and sewing pace levers recompute overtime, split cap, and projection without altering historical progress or BEHIND_PLAN", () => {
  const { rows, order } = story();
  const recordedHealth = assess(rows, order, TODAY);
  const recordedSewn = recordedHealth.stages.find((s) => s.stage === "sewing")!.good;
  const recordedPacked = recordedHealth.stages.find((s) => s.stage === "packing")!.good;
  const recordedBehind = recordedHealth.risks.find((r) => r.rule === "BEHIND_PLAN");

  /* Packing slowed to 1,400/day makes PO-2048 miss the vessel, and overtime recovers it at $1,050. */
  const slowPack = simulateWhatIf(rows, order, TODAY, { packingDailyPace: 1400 });
  expect(slowPack.active).toBe(true);
  expect(slowPack.options.needed).toBe(true);
  expect([opt(slowPack, "overtime").status, opt(slowPack, "overtime").addedCost]).toEqual(["available", 2 * 3 * 7 * 25]);
  expect(slowPack.health.stages.find((s) => s.stage === "packing")!.good).toBe(recordedPacked);
  expect(slowPack.baseline.packLimit).toBeLessThan(whatIfBaseline(rows, order, recordedHealth, TODAY).packLimit);
  /* Packing dailyPlan is not mutated, so BEHIND_PLAN stays identical to recorded. */
  expect(slowPack.rows.orderStages).toBe(rows.orderStages);
  expect(slowPack.health.risks.find((r) => r.rule === "BEHIND_PLAN")).toEqual(recordedBehind);

  /* Sewing slowed to 800/day pushes projected finish past cut-off without rewriting sewn good count. */
  const slowSew = simulateWhatIf(rows, order, TODAY, { sewingDailyPace: 800 });
  expect(slowSew.active).toBe(true);
  expect(slowSew.health.missesVessel).toBe(true);
  expect(slowSew.health.stages.find((s) => s.stage === "sewing")!.good).toBe(recordedSewn);
  expect(slowSew.health.assumptions.join(" ")).toMatch(/simulated 800 a day/);

  /* Non-positive, NaN, or already-finished stage paces are ignored safely. */
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: 0, packingDailyPace: -100 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: Number.NaN }).active).toBe(false);
  const sewnDone = story("po-2057");
  expect(simulateWhatIf(sewnDone.rows, sewnDone.order, TODAY, { sewingDailyPace: 500 }).active).toBe(false);
});

test("air freight rate below sea rate is rejected; equal to sea rate gives zero added freight", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);

  const belowSea = simulateWhatIf(rows, order, TODAY, { airRatePerKg: 0.25 });
  expect(belowSea.active).toBe(false);
  expect(opt(belowSea, "air").addedCost).toBe(57600);

  const equalSea = simulateWhatIf(rows, order, TODAY, { airRatePerKg: 0.5 });
  expect(equalSea.active).toBe(true);
  expect(opt(equalSea, "air").addedCost).toBe(0);
  expect(opt(equalSea, "split").addedCost).toBe(0);
});

test("malformed orders with calculation errors never throw in whatIfBaseline or simulateWhatIf", () => {
  const missingStages = story();
  missingStages.rows.orderStages = missingStages.rows.orderStages.filter((s) => s.orderId !== "po-2048");
  const badHealth = assess(missingStages.rows, missingStages.order, TODAY);
  expect(badHealth.problem).toBeTruthy();
  expect(() => whatIfBaseline(missingStages.rows, missingStages.order, badHealth, TODAY)).not.toThrow();
  const res1 = simulateWhatIf(missingStages.rows, missingStages.order, TODAY, { airRatePerKg: 6, materialEta: "2026-12-28" });
  expect(res1.active).toBe(false);
  expect(res1.health.problem).toBeTruthy();

  const missingFabricRate = story();
  missingFabricRate.rows.figures = missingFabricRate.rows.figures.filter((f) => !(f.orderId === "po-2048" && f.name === "fabric_per_piece"));
  const badHealth2 = assess(missingFabricRate.rows, missingFabricRate.order, TODAY);
  expect(badHealth2.problem).toBeTruthy();
  const res2 = simulateWhatIf(missingFabricRate.rows, missingFabricRate.order, TODAY, { materialEta: "2026-12-28" });
  expect(res2.active).toBe(false);
  expect(res2.health.problem).toBeTruthy();
});

test("whatIfBounds and simulateWhatIf reject zero, negative, and above-max values uniformly across all 5 numeric levers", () => {
  const { rows, order } = story();
  slip(rows, "2026-12-28");
  confirm(rows);

  const health = assess(rows, order, TODAY);
  const baseline = whatIfBaseline(rows, order, health, TODAY);
  const bounds = whatIfBounds(baseline);

  /* Recorded sewing pace (e.g. 2640 on seed) sits inside [min, max] with step-1 alignment. */
  const sewRec = Math.round(baseline.sewingDailyPace);
  expect(bounds.sewingDailyPace.min).toBe(1);
  expect(sewRec).toBeGreaterThanOrEqual(bounds.sewingDailyPace.min);
  expect(sewRec).toBeLessThanOrEqual(bounds.sewingDailyPace.max);

  /* Zero and negative values are rejected uniformly for every numeric lever. */
  expect(simulateWhatIf(rows, order, TODAY, { airRatePerKg: 0 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { airRatePerKg: -5 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { fobPerPiece: 0 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { fobPerPiece: -12 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { splitReadyQty: 0 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { splitReadyQty: -100 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: 0 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: -200 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { packingDailyPace: 0 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { packingDailyPace: -50 }).active).toBe(false);

  /* Above-max values are rejected instead of clamping silently. */
  expect(simulateWhatIf(rows, order, TODAY, { airRatePerKg: bounds.airRatePerKg.max + 1 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { fobPerPiece: bounds.fobPerPiece.max + 1 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { splitReadyQty: bounds.splitReadyQty.max + 1 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: bounds.sewingDailyPace.max + 1 }).active).toBe(false);
  expect(simulateWhatIf(rows, order, TODAY, { packingDailyPace: bounds.packingDailyPace.max + 1 }).active).toBe(false);

  /* Valid boundary values are accepted cleanly. */
  expect(simulateWhatIf(rows, order, TODAY, { airRatePerKg: bounds.airRatePerKg.min }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { airRatePerKg: bounds.airRatePerKg.max }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { fobPerPiece: bounds.fobPerPiece.min }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { fobPerPiece: bounds.fobPerPiece.max }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { splitReadyQty: 1 }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { splitReadyQty: bounds.splitReadyQty.max }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { sewingDailyPace: bounds.sewingDailyPace.max }).active).toBe(true);
  expect(simulateWhatIf(rows, order, TODAY, { packingDailyPace: bounds.packingDailyPace.max }).active).toBe(true);
});
