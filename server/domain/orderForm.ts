/* An order as a form: read from the records, and checked before it is saved.
   The browser and the server run the same checks. */
import type { OrderForm } from "../../shared/commands.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import { calendarOf } from "./calendar.js";
import { dayName, num } from "./format.js";
import type { Order } from "./health.js";
import { current } from "./history.js";
import type { Persona } from "./permissions.js";
import { stageDays } from "./plan.js";
import { effectiveReports } from "./progress.js";
import type { Rows } from "./rows.js";

export const LONGEST_STAGE = 250;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const duplicate = (names: string[]) => names.find((n, i) => names.findIndex((x) => same(x, n)) !== i);

export function orderToForm(rows: Rows, order: Order): OrderForm {
  const figures = current(rows.figures.filter((f) => f.orderId === order.id && f.name === "fabric_per_piece"));
  const shipment = rows.shipments.find((x) => x.orderId === order.id);
  return {
    poNumber: order.poNumber,
    buyerId: order.buyerId,
    merchandiserId: order.merchandiserId,
    factoryId: order.factoryId,
    style: order.style,
    qty: order.qty,
    exFactoryDate: order.exFactoryDate,
    colours: rows.orderColours.filter((c) => c.orderId === order.id).map((c) => ({ colour: c.colour, qty: c.qty, perPiece: figures.find((f) => f.colour === c.colour)?.value ?? 0 })),
    materials: rows.materialRequirements.filter((m) => m.orderId === order.id).map((m) => ({ id: m.id, item: m.item, colour: m.colour ?? null, unit: m.unit, required: m.requiredQty ?? null, neededFor: m.neededFor ?? "cutting", needBy: m.needBy, supplierId: m.supplierId, chosenBy: m.chosenBy ?? "factory", promised: null })),
    stages: STAGE_KEYS.flatMap((stage) => rows.orderStages.filter((x) => x.orderId === order.id && x.stage === stage).map((x) => ({ stage, start: x.plannedStart, daily: x.dailyPlan }))),
    shipment: {
      route: shipment?.route ?? "",
      vessel: shipment?.vessel ?? "",
      cutoff: shipment?.bookingCutoff ?? order.shipCutoff,
      etd: shipment?.etd ?? order.shipCutoff,
      mode: shipment?.mode ?? "sea",
      rest: shipment?.restQty && shipment.restBy ? { qty: shipment.restQty, by: shipment.restBy } : null,
      next: shipment?.nextVessel && shipment.nextBookingCutoff && shipment.nextEtd ? { vessel: shipment.nextVessel, cutoff: shipment.nextBookingCutoff, etd: shipment.nextEtd } : null,
    },
  };
}

/** The same text for the same form, whatever order its keys arrive in. */
export const fingerprint = (form: unknown): string =>
  JSON.stringify(form, (_, value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value));

/** Everything wrong with the form, in the order a person reads it. Empty means it can be saved. */
export function checkOrderForm(rows: Rows, persona: Persona, form: OrderForm, existing: Order | null, today: string): string[] {
  const errors: string[] = [];
  const { isWorkingDay } = calendarOf(rows);
  const need = (ok: unknown, message: string) => {
    if (!ok) errors.push(message);
  };
  const was = existing ? orderToForm(rows, existing) : null;

  /* The order itself */
  need(!rows.orders.some((o) => o.id !== existing?.id && same(o.poNumber, form.poNumber)), `${form.poNumber} already exists.`);
  need(rows.buyers.some((b) => b.id === form.buyerId), "Choose a buyer.");
  need(rows.factories.some((f) => f.id === form.factoryId), "Choose a factory.");
  need(rows.personas.some((p) => p.id === form.merchandiserId && p.role === "merchandiser"), "Choose a merchandiser.");
  if (persona.role === "merchandiser") need(form.merchandiserId === persona.id, "A merchandiser enters only their own orders.");
  if (form.exFactoryDate !== was?.exFactoryDate) need(isWorkingDay(form.exFactoryDate), `The ex-factory date, ${dayName(form.exFactoryDate)}, is a day off.`);
  if (form.exFactoryDate !== was?.exFactoryDate) need(form.exFactoryDate >= today, "The ex-factory date is in the past.");

  /* Colours */
  const twice = duplicate(form.colours.map((c) => c.colour));
  need(!twice, `${twice} is listed twice.`);
  const total = form.colours.reduce((sum, c) => sum + c.qty, 0);
  if (form.colours.length) need(total === form.qty, `The colours add up to ${num(total)} pieces, but the order is ${num(form.qty)}.`);

  /* Materials */
  for (const m of form.materials) {
    const label = m.colour ? `${m.item} (${m.colour})` : m.item;
    need(rows.suppliers.some((s) => s.id === m.supplierId), `Choose a supplier for ${label}.`);
    if (m.required === null) need(m.neededFor === "cutting", `${label} is cut, so it is needed for cutting.`);
    if (m.required === null) need(form.colours.some((c) => c.colour === m.colour), `Enter how much ${label} is needed.`);
    if (m.promised) {
      need(!m.id, `${label} already has its own promise records.`);
      need(m.promised >= today, `The promised date for ${label} is in the past.`);
      need(persona.role === "merchandiser", "Only the merchandiser records supplier promises.");
    }
  }
  for (const c of form.colours) need(form.materials.filter((m) => m.colour === c.colour && m.required === null).length === 1, `${c.colour} needs one main fabric.`);

  /* Production plan */
  form.stages.forEach((s, i) => {
    const title = s.stage[0].toUpperCase() + s.stage.slice(1);
    need(s.stage === STAGE_KEYS[i], "The four stages must be in order.");
    if (s.start !== was?.stages[i]?.start) need(isWorkingDay(s.start), `${title} starts on ${dayName(s.start)}, a day off.`);
    if (i > 0) need(s.start >= form.stages[i - 1].start, `${title} starts before ${form.stages[i - 1].stage}.`);
    need(stageDays(form.qty, s.daily) <= LONGEST_STAGE, `${title} would take ${num(stageDays(form.qty, s.daily))} working days at ${num(s.daily)} a day.`);
  });

  /* Shipment */
  const { cutoff, etd, next, rest, mode } = form.shipment;
  if (fingerprint({ rest, mode }) !== fingerprint({ rest: was?.shipment.rest ?? null, mode: was?.shipment.mode ?? "sea" })) errors.push("The agreed split or flight is changed by a decision, not by editing.");
  if (rest) need(rest.qty < form.qty, `${num(rest.qty)} pieces are booked to fly, so the order must be larger than that.`);
  need((rest?.by ?? cutoff) >= form.exFactoryDate, rest ? "The flight is before the ex-factory date." : "The cut-off is before the ex-factory date.");
  need(etd >= cutoff, "The vessel departs before its cut-off.");
  if (next) {
    need(next.cutoff > cutoff, "The next vessel's cut-off must be after the booked one.");
    need(next.etd >= next.cutoff && next.etd > etd, "The next vessel must depart after its cut-off and after the booked vessel.");
  }

  /* What has already happened cannot be edited away. */
  if (existing && was) {
    const reports = effectiveReports(rows.productionReports.filter((r) => r.orderId === existing.id));
    const made = Math.max(0, ...STAGE_KEYS.map((k) => reports.filter((r) => r.stage === k).reduce((sum, r) => sum + r.good, 0)));
    need(form.qty >= made, `${num(made)} pieces are already reported, so the order cannot be smaller.`);
    const touched = (id: string) => rows.materialEvents.some((e) => e.requirementId === id);
    if (form.factoryId !== was.factoryId) need(!reports.length && !was.materials.some((m) => touched(m.id!)), "The factory cannot change once work or material is recorded.");
    const ready = current(rows.dispatchConfirmations.filter((c) => c.orderId === existing.id));
    for (const r of ready) need((form.colours.find((c) => c.colour === r.colour)?.qty ?? 0) >= r.qty, `The floor confirmed ${num(r.qty)} ${r.colour} pieces, so it cannot go below that.`);
    for (const old of was.materials) {
      const label = old.colour ? `${old.item} (${old.colour})` : old.item;
      const kept = form.materials.find((m) => m.id === old.id);
      if (!kept) need(!touched(old.id!), `${label} has promises or arrivals recorded, so it cannot be removed.`);
      else {
        need(kept.colour === old.colour, `${label} cannot change colour.`);
        if (touched(old.id!)) need(kept.supplierId === old.supplierId && kept.unit === old.unit, `${label} has promises or arrivals recorded, so its supplier and unit stay.`);
      }
    }
  }
  const known = new Set(was?.materials.map((m) => m.id));
  const ids = form.materials.flatMap((m) => m.id ?? []);
  need(ids.every((id) => known.has(id)) && new Set(ids).size === ids.length, "A material does not belong to this order. Reload and try again.");
  return errors;
}
