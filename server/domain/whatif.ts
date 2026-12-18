/* Pure in-memory What-If simulator for one order's Options desk.
   Never writes to the database and never mutates the input rows. All outputs
   carry simulated / illustrative labels in the UI (invariant 10) and cannot
   be committed (invariant 15). */
import type { FIGURE_NAMES } from "../../shared/enums.js";
import { addDays } from "./calendar.js";
import { assess, type Health, type Order, type RateOverrides } from "./health.js";
import { current } from "./history.js";
import { buildOptions, inputsOf, packableByCutoff, type Options } from "./options.js";
import type { Rows } from "./rows.js";

type FigureName = (typeof FIGURE_NAMES)[number];

export type WhatIfOverrides = {
  /** Simulated air freight rate ($/kg). */
  airRatePerKg?: number;
  /** Simulated FOB price ($/piece). */
  fobPerPiece?: number;
  /** Simulated total pieces ready to dispatch on the booked vessel for a split. */
  splitReadyQty?: number;
  /** Simulated arrival date ("YYYY-MM-DD") for outstanding materials. */
  materialEta?: string;
  /** Simulated daily sewing pace (pieces/working day). */
  sewingDailyPace?: number;
  /** Simulated daily packing pace (pieces/working day). */
  packingDailyPace?: number;
};

export type WhatIfBaseline = {
  airRatePerKg: number | null;
  seaRatePerKg: number | null;
  kgPerPiece: number | null;
  fobPerPiece: number | null;
  /** Floor-confirmed ready total across all colours, or null if not fully confirmed. */
  confirmedSplitQty: number | null;
  /** Fabric-in-hand estimate across colours (could be made, not finished goods). */
  fabricSplitEstimate: number;
  /** Maximum pieces packing can finish by the vessel cut-off. */
  packLimit: number;
  /** Maximum split ready pieces supportable by fabric and packing. */
  splitCap: number;
  /** True when colours are recorded and nothing has left or been booked to fly yet. */
  canSplit: boolean;
  /** Latest promised date among outstanding materials, or null when unpromised or none waiting. */
  materialEta: string | null;
  /** Label of waiting material(s) affected by the arrival-date lever. */
  materialLabel: string | null;
  hasWaitingMaterial: boolean;
  /** Current effective daily sewing pace (last 3-day average or planned). */
  sewingDailyPace: number;
  /** Current planned daily packing pace. */
  packingDailyPace: number;
  sewingDone: boolean;
  packingDone: boolean;
};

export type WhatIfResult = {
  /** True when at least one valid override was applied. */
  active: boolean;
  overrides: WhatIfOverrides;
  rows: Rows;
  health: Health;
  options: Options;
  /** Baseline derived from the simulated rows (so caps like splitCap react to packing pace). */
  baseline: WhatIfBaseline;
};

export type BoundRange = { min: number; max: number };

export type LeverBounds = {
  airRatePerKg: BoundRange;
  fobPerPiece: BoundRange;
  splitReadyQty: BoundRange;
  sewingDailyPace: BoundRange;
  packingDailyPace: BoundRange;
};

/** Computes uniform min/max bounds for all numeric What-If levers so domain math and UI sliders never diverge. */
export function whatIfBounds(recorded: WhatIfBaseline, active: WhatIfBaseline = recorded): LeverBounds {
  const sewBase = Math.max(1, Math.round(recorded.sewingDailyPace));
  const packBase = Math.max(1, Math.round(recorded.packingDailyPace));
  return {
    airRatePerKg: {
      min: Math.max(0.01, recorded.seaRatePerKg ?? 0.01),
      max: Math.max(25, Math.ceil((recorded.airRatePerKg ?? 5) * 3)),
    },
    fobPerPiece: {
      min: 0.01,
      max: Math.max(50, Math.ceil((recorded.fobPerPiece ?? 12) * 3)),
    },
    splitReadyQty: {
      min: active.splitCap > 0 ? 1 : 0,
      max: Math.max(0, active.splitCap),
    },
    sewingDailyPace: {
      min: 1,
      max: Math.max(100, Math.ceil(sewBase * 2)),
    },
    packingDailyPace: {
      min: 1,
      max: Math.max(100, Math.ceil(packBase * 2)),
    },
  };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Keep simulated dates in a 2-year horizon so day-by-day working-day loops stay instant. */
export const MAX_SIM_HORIZON_DAYS = 730;

function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isValidSimDate(value: string, today: string): boolean {
  return isIsoDate(value) && value >= today && value <= addDays(today, MAX_SIM_HORIZON_DAYS);
}

const isPositive = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Extracts the current levers and caps for one order from recorded (or simulated) rows. */
export function whatIfBaseline(rows: Rows, order: Order, health: Health, today: string): WhatIfBaseline {
  const { figure, confirmations, colours, shipment } = inputsOf(rows, order);
  if (health.problem) {
    return {
      airRatePerKg: figure("air_rate_per_kg")?.value ?? null,
      seaRatePerKg: figure("sea_rate_per_kg")?.value ?? null,
      kgPerPiece: figure("kg_per_piece")?.value ?? null,
      fobPerPiece: figure("fob_per_piece")?.value ?? null,
      confirmedSplitQty: null,
      fabricSplitEstimate: 0,
      packLimit: 0,
      splitCap: 0,
      canSplit: false,
      materialEta: null,
      materialLabel: null,
      hasWaitingMaterial: false,
      sewingDailyPace: 0,
      packingDailyPace: 0,
      sewingDone: true,
      packingDone: true,
    };
  }
  const left = order.qty - health.shipped;
  const flying = shipment?.mode === "air" ? left : Math.min(left, shipment?.restQty ?? 0);
  const apart = flying > 0 || health.shipped > 0;
  const canSplit = colours.length > 0 && !apart;

  const confirmedByColour = new Map(confirmations.map((c) => [c.colour, c.qty]));
  const hasAll = colours.length > 0 && colours.every((c) => confirmedByColour.has(c.colour));
  const confirmedSplitQty = hasAll ? colours.reduce((sum, c) => sum + confirmedByColour.get(c.colour)!, 0) : null;
  const fabricSplitEstimate = health.materials.reduce((sum, m) => sum + (m.canMake ?? 0), 0);
  const packLimit = packableByCutoff(rows, order, health, today);
  const splitCap = canSplit ? Math.min(order.qty, fabricSplitEstimate, packLimit) : 0;

  const waiting = health.materials.filter((m) => m.outstanding > 0);
  const etas = waiting.map((m) => m.coveredBy).filter((d): d is string => Boolean(d)).sort();
  const materialEta = etas.at(-1) ?? null;
  const materialLabel =
    waiting.length === 0
      ? null
      : waiting.length === 1
        ? `${waiting[0].item}${waiting[0].colour ? ` (${waiting[0].colour})` : ""}`
        : `${waiting.length} waiting materials`;

  return {
    airRatePerKg: figure("air_rate_per_kg")?.value ?? null,
    seaRatePerKg: figure("sea_rate_per_kg")?.value ?? null,
    kgPerPiece: figure("kg_per_piece")?.value ?? null,
    fobPerPiece: figure("fob_per_piece")?.value ?? null,
    confirmedSplitQty,
    fabricSplitEstimate,
    packLimit,
    splitCap,
    canSplit,
    materialEta,
    materialLabel,
    hasWaitingMaterial: waiting.length > 0,
    sewingDailyPace: health.input.rates.sewing,
    packingDailyPace: health.input.rates.packing,
    sewingDone: health.input.remaining.sewing <= 0,
    packingDone: health.input.remaining.packing <= 0,
  };
}

function allocateSplit(caps: { colour: string; ordered: number; cap: number }[], target: number): { colour: string; qty: number }[] {
  const totalCap = caps.reduce((sum, c) => sum + c.cap, 0);
  const out = caps.map((c) => ({ colour: c.colour, qty: 0 }));
  if (target <= 0 || caps.length === 0) return out;

  if (target <= totalCap && totalCap > 0) {
    let assigned = 0;
    for (let i = 0; i < caps.length; i++) {
      const share = Math.min(caps[i].cap, Math.floor((target * caps[i].cap) / totalCap));
      out[i].qty = share;
      assigned += share;
    }
    let remainder = target - assigned;
    for (let i = 0; i < caps.length && remainder > 0; i++) {
      const room = caps[i].cap - out[i].qty;
      const take = Math.min(room, remainder);
      out[i].qty += take;
      remainder -= take;
    }
    return out;
  }

  /* At or above total fabric estimate: fill each colour to its cap first, then
     distribute excess up to ordered qty so buildOptions' own guard catches it (invariant 14). */
  let assigned = 0;
  for (let i = 0; i < caps.length; i++) {
    out[i].qty = caps[i].cap;
    assigned += caps[i].cap;
  }
  let remainder = target - assigned;
  for (let i = 0; i < caps.length && remainder > 0; i++) {
    const room = Math.max(0, caps[i].ordered - out[i].qty);
    const take = Math.min(room, remainder);
    out[i].qty += take;
    remainder -= take;
  }
  return out;
}

function overrideFigure(rows: Rows, order: Order, today: string, name: FigureName, value: number): Rows {
  const existing = current(rows.figures.filter((f) => f.orderId === order.id)).find((f) => f.name === name && (f.colour ?? "") === "");
  return {
    ...rows,
    figures: [
      ...rows.figures,
      {
        id: `whatif-fig-${order.id}-${name}`,
        orderId: order.id,
        name,
        colour: "",
        value,
        enteredBy: existing?.enteredBy ?? order.merchandiserId,
        enteredAt: `${today}T00:00:00Z`,
        supersedesId: existing?.id ?? null,
      },
    ],
  };
}

/** Runs an in-memory simulation for one order across up to 5 levers and returns
    the recomputed health and options without touching the input rows or database. */
export function simulateWhatIf(rows: Rows, order: Order, today: string, overrides: WhatIfOverrides = {}): WhatIfResult {
  const initialHealth = assess(rows, order, today);
  if (initialHealth.problem) {
    return {
      active: false,
      overrides: {},
      rows,
      health: initialHealth,
      options: buildOptions(rows, order, initialHealth, today),
      baseline: whatIfBaseline(rows, order, initialHealth, today),
    };
  }

  let simRows: Rows = rows;
  const rateOverrides: RateOverrides = {};
  const applied: WhatIfOverrides = {};
  let active = false;
  const recordedBaseline = whatIfBaseline(rows, order, initialHealth, today);
  const bounds = whatIfBounds(recordedBaseline, recordedBaseline);
  const recordedSea = inputsOf(simRows, order).figure("sea_rate_per_kg")?.value;

  if (
    isPositive(overrides.airRatePerKg) &&
    overrides.airRatePerKg >= bounds.airRatePerKg.min &&
    overrides.airRatePerKg <= bounds.airRatePerKg.max &&
    (recordedSea === undefined || overrides.airRatePerKg >= recordedSea)
  ) {
    simRows = overrideFigure(simRows, order, today, "air_rate_per_kg", overrides.airRatePerKg);
    applied.airRatePerKg = overrides.airRatePerKg;
    active = true;
  }

  if (
    isPositive(overrides.fobPerPiece) &&
    overrides.fobPerPiece >= bounds.fobPerPiece.min &&
    overrides.fobPerPiece <= bounds.fobPerPiece.max
  ) {
    simRows = overrideFigure(simRows, order, today, "fob_per_piece", overrides.fobPerPiece);
    applied.fobPerPiece = overrides.fobPerPiece;
    active = true;
  }

  if (typeof overrides.materialEta === "string" && isValidSimDate(overrides.materialEta, today)) {
    const waiting = initialHealth.materials.filter((m) => m.outstanding > 0);
    if (waiting.length > 0) {
      const nextEvents = [...simRows.materialEvents];
      for (const m of waiting) {
        const liveCommitments = current(m.events).filter((e) => e.kind === "commitment" && e.state === "confirmed");
        if (liveCommitments.length === 0) {
          nextEvents.push({
            id: `whatif-mat-${m.id}-0`,
            requirementId: m.id,
            kind: "commitment",
            qty: m.outstanding,
            date: overrides.materialEta,
            state: "confirmed",
            sourceType: "whatif",
            actorId: null,
            recordedAt: `${today}T00:00:00Z`,
            note: "Simulated what-if",
            supersedesId: null,
          });
        } else {
          nextEvents.push({
            id: `whatif-mat-${m.id}-0`,
            requirementId: m.id,
            kind: "commitment",
            qty: m.outstanding,
            date: overrides.materialEta,
            state: "confirmed",
            sourceType: "whatif",
            actorId: null,
            recordedAt: `${today}T00:00:00Z`,
            note: "Simulated what-if",
            supersedesId: liveCommitments[0].id,
          });
          for (let i = 1; i < liveCommitments.length; i++) {
            nextEvents.push({
              id: `whatif-mat-${m.id}-${i}`,
              requirementId: m.id,
              kind: "commitment",
              qty: 0,
              date: overrides.materialEta,
              state: "superseded",
              sourceType: "whatif",
              actorId: null,
              recordedAt: `${today}T00:00:00Z`,
              note: "Simulated what-if",
              supersedesId: liveCommitments[i].id,
            });
          }
        }
      }
      simRows = { ...simRows, materialEvents: nextEvents };
      applied.materialEta = overrides.materialEta;
      active = true;
    }
  }

  if (isPositive(overrides.sewingDailyPace) && initialHealth.input.remaining.sewing > 0) {
    const pace = Math.round(overrides.sewingDailyPace);
    if (pace >= bounds.sewingDailyPace.min && pace <= bounds.sewingDailyPace.max) {
      rateOverrides.sewing = pace;
      applied.sewingDailyPace = pace;
      active = true;
    }
  }

  if (isPositive(overrides.packingDailyPace) && initialHealth.input.remaining.packing > 0) {
    const pace = Math.round(overrides.packingDailyPace);
    if (pace >= bounds.packingDailyPace.min && pace <= bounds.packingDailyPace.max) {
      rateOverrides.packing = pace;
      applied.packingDailyPace = pace;
      active = true;
    }
  }

  if (isPositive(overrides.splitReadyQty)) {
    const { colours, confirmations, shipment } = inputsOf(simRows, order);
    const baseHealth = assess(simRows, order, today, Object.keys(rateOverrides).length ? rateOverrides : undefined);
    const left = order.qty - baseHealth.shipped;
    const flying = shipment?.mode === "air" ? left : Math.min(left, shipment?.restQty ?? 0);
    const apart = flying > 0 || baseHealth.shipped > 0;
    const activeSplitCap = whatIfBaseline(simRows, order, baseHealth, today).splitCap;
    const target = Math.round(overrides.splitReadyQty);
    if (colours.length > 0 && !apart && activeSplitCap > 0 && target >= 1 && target <= activeSplitCap) {
      const caps = colours.map((c) => ({
        colour: c.colour,
        ordered: c.qty,
        cap: baseHealth.materials.find((m) => m.colour === c.colour && m.canMake !== null)?.canMake ?? 0,
      }));
      const allocated = allocateSplit(caps, target);
      const nextConfirmations = [...simRows.dispatchConfirmations];
      for (const { colour, qty } of allocated) {
        const prev = confirmations.find((c) => c.colour === colour);
        nextConfirmations.push({
          id: `whatif-disp-${order.id}-${colour}`,
          orderId: order.id,
          colour,
          qty,
          confirmedBy: prev?.confirmedBy ?? order.merchandiserId,
          confirmedAt: `${today}T00:00:00Z`,
          supersedesId: prev?.id ?? null,
        });
      }
      simRows = { ...simRows, dispatchConfirmations: nextConfirmations };
      applied.splitReadyQty = target;
      active = true;
    }
  }

  const health = assess(simRows, order, today, Object.keys(rateOverrides).length ? rateOverrides : undefined);
  const rawOptions = buildOptions(simRows, order, health, today);
  /* A simulated split ready quantity is never floor-confirmed (invariants 10 & 14). */
  const options: Options =
    applied.splitReadyQty !== undefined
      ? {
          ...rawOptions,
          options: rawOptions.options.map((o) => (o.id === "split" && o.status !== "not_possible" ? { ...o, estimate: true } : o)),
        }
      : rawOptions;

  return {
    active,
    overrides: applied,
    rows: simRows,
    health,
    options,
    baseline: whatIfBaseline(simRows, order, health, today),
  };
}
