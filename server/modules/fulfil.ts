/* Closing the loop: the buyer's answer, the rebooked plan, and what leaves. */
import type { Command } from "../../shared/commands.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import { calendarOf } from "../domain/calendar.js";
import { decisionOf, inputsChanged, type DecisionEffect } from "../domain/decision.js";
import { dayName, num } from "../domain/format.js";
import { assess, type Order } from "../domain/health.js";
import { current } from "../domain/history.js";
import type { ConditionKind } from "../domain/options.js";
import { orderToForm } from "../domain/orderForm.js";
import type { Persona } from "../domain/permissions.js";
import { stageDays, stageEnd } from "../domain/plan.js";
import { stageFinishes } from "../domain/projection.js";
import type { Rows } from "../domain/rows.js";
import { shippingOf } from "../domain/shipping.js";
import { fail, type Change, type Context, type Outcome } from "./outcome.js";

type Do<T extends Command["type"]> = Extract<Command, { type: T }>;

export function settle(rows: Rows, persona: Persona, order: Order, { agreed, date, note }: Do<"settle">, { today, at, newId }: Context): Outcome {
  const decision = decisionOf(rows, order.id);
  if (decision?.status !== "approved") return fail("The manager has not approved an option yet.");
  const { option, title, buyer, departures } = (decision.effect as DecisionEffect).inputs;
  if (option === "overtime") return fail("Overtime keeps the booked dates, so there is nothing to rebook.");
  if (inputsChanged(rows, order, decision, today)) return fail("The inputs changed since approval. Ask the manager to review.", 409);

  const conditions = current(rows.conditions.filter((c) => c.orderId === order.id));
  const record = (kind: ConditionKind, state: "unknown" | "confirmed" | "not_allowed", why: string | null, replaces = conditions.find((c) => c.kind === kind)?.id) => ({ id: newId(), orderId: order.id, kind, state, note: why, recordedBy: persona.id, recordedAt: at, supersedesId: replaces ?? null });
  const event = (type: string, summary: string, data: Record<string, unknown> | null = null) => ({ id: newId(), orderId: order.id, type, summary, sourceType: "action", sourceId: decision.id, actorId: persona.id, occurredAt: at, data });

  if (!agreed) {
    if (!buyer) return fail("This plan does not wait for the buyer.");
    if (!note.trim()) return fail("Write what the buyer said.");
    return { ok: true, change: { insert: { conditions: [record(buyer, "not_allowed", note)], events: [event("reply", `The buyer refused “${title.toLowerCase()}”: ${note}`)] }, rejectActions: [decision.id!] } };
  }

  const { isWorkingDay, addWorkingDays } = calendarOf(rows);
  const shipment = rows.shipments.find((x) => x.orderId === order.id);
  if (!shipment) return fail("This order has no shipment to rebook.");
  if (!date) return fail("Enter the agreed ex-factory date.");
  if (date < today) return fail("The agreed date is in the past.");
  if (!isWorkingDay(date)) return fail(`${dayName(date)} is a day off.`);
  const plannedDate = departures.at(-1)?.date;
  if (option !== "next_vessel" && plannedDate && date > addWorkingDays(plannedDate, 14)) {
    return fail("The agreed date is too far past the approved plan. Ask the manager to review.");
  }

  let booked = { ...shipment, nextVessel: shipment.nextVessel ?? null };
  if (option === "next_vessel") {
    if (!shipment.nextEtd || !shipment.nextBookingCutoff || shipment.nextEtd !== departures[0].date) return fail("The next vessel has changed since the approval. Ask the manager to review.", 409);
    if (date > shipment.nextBookingCutoff) return fail(`The agreed date is after the next vessel's cut-off, ${dayName(shipment.nextBookingCutoff)}.`);
    booked = { ...booked, vessel: shipment.nextVessel ?? "To be named", bookingCutoff: shipment.nextBookingCutoff, etd: shipment.nextEtd, nextVessel: null, nextBookingCutoff: null, nextEtd: null };
  } else if (departures.length > 1 || (option === "air" && shipment.mode === "sea" && shipment.restQty !== null && title === "Move the flight")) {
    booked = { ...booked, restQty: departures.at(-1)!.qty, restBy: date };
  } else {
    booked = { ...booked, mode: "air", vessel: "By air", bookingCutoff: date, etd: date, restQty: null, restBy: null };
  }

  /* The plan is restated from where the work stands, so "behind" means behind the agreed plan. */
  const health = assess(rows, order, today);
  const finishes = stageFinishes(health.input);
  let prevStart = "";
  const stages = STAGE_KEYS.map((stage) => {
    const plan = rows.orderStages.find((x) => x.orderId === order.id && x.stage === stage)!;
    const good = health.stages.find((x) => x.stage === stage)!.good;
    const begun = good > 0 || plan.plannedStart <= today;
    let rawStart = begun ? addWorkingDays(today, -Math.floor(good / Math.max(1, plan.dailyPlan))) : plan.plannedStart;
    /* A stage waiting for material cannot keep a daily pace from today, so its
       plan also never asks for more than the projected finish needs. */
    const finish = finishes?.[stage];
    if (begun && finish) {
      const fromFinish = addWorkingDays(finish, 1 - stageDays(order.qty, plan.dailyPlan));
      if (fromFinish > rawStart) rawStart = fromFinish;
    }
    const plannedStart = prevStart && rawStart < prevStart ? prevStart : rawStart;
    prevStart = plannedStart;
    return { ...plan, plannedStart, plannedEnd: stageEnd(calendarOf(rows), plannedStart, order.qty, plan.dailyPlan) };
  });
  const materials = rows.materialRequirements.filter((m) => m.orderId === order.id).map((m) => {
    const now = health.materials.find((x) => x.id === m.id);
    return now && now.shortByNeedBy > 0 && now.coveredBy ? { ...m, needBy: now.coveredBy } : m;
  });

  const yes = buyer ? record(buyer, "confirmed", note || null) : null;
  const letter = option === "next_vessel" ? conditions.find((c) => c.kind === "lc_later_date") : undefined;
  const change: Change = {
    rejectActions: [],
    executeAction: { id: decision.id!, at },
    order: {
      order: { ...order, exFactoryDate: date, shipCutoff: booked.restBy ?? booked.bookingCutoff },
      stages, materials, removedMaterials: [], shipment: booked,
      colours: rows.orderColours.filter((c) => c.orderId === order.id),
    },
    insert: {
      /* This agreement covers these dates only: another delay has to be agreed again. */
      conditions: [...(yes ? [yes, record(yes.kind, "unknown", "Used for the agreed plan", yes.id)] : []), ...(letter && letter.state === "confirmed" ? [record("lc_later_date", "unknown", "Used for the agreed plan")] : [])],
      events: [event(buyer ? "reply" : "decision", `${buyer ? "The buyer agreed. " : ""}Rebooked: ${title.toLowerCase()}, ex-factory ${dayName(order.exFactoryDate)} → ${dayName(date)}${note && ` (${note})`}`, { before: orderToForm(rows, order) })],
    },
  };
  return { ok: true, change };
}

export function ship(rows: Rows, persona: Persona, order: Order, command: Do<"ship">, { today, at, newId }: Context): Outcome {
  const { shipped } = shippingOf(rows, order);
  const packed = assess(rows, order, today).stages.find((x) => x.stage === "packing")!.good;
  const ready = packed - shipped;
  if (command.date > today) return fail("A departure cannot be dated after today.");
  if (command.qty > ready) return fail(ready > 0 ? `Only ${num(ready)} packed pieces are still here.` : "No packed pieces are waiting to leave.");
  const total = shipped + command.qty;
  const final = command.final || total === order.qty;
  if (final && total < order.qty && !command.note.trim()) return fail(`This closes the order ${num(order.qty - total)} pieces short. Say why.`);
  const id = newId();
  return {
    ok: true,
    change: {
      rejectActions: [],
      insert: {
        departures: [{ id, orderId: order.id, qty: command.qty, mode: command.mode, date: command.date, final, note: command.note || null, recordedBy: persona.id, recordedAt: at, supersedesId: null }],
        events: [{ id: newId(), orderId: order.id, type: "departure", sourceType: "departure", sourceId: id, actorId: persona.id, occurredAt: at, summary: `${num(command.qty)} pieces left by ${command.mode} on ${dayName(command.date)}${final ? (total < order.qty ? `. Closed ${num(order.qty - total)} short: ${command.note}` : ". Order complete") : ""}` }],
      },
    },
  };
}

export function undoShip(rows: Rows, persona: Persona, order: Order, { departureId, reason }: Do<"undo_ship">, { at, newId }: Context): Outcome {
  const old = shippingOf(rows, order).live.find((d) => d.id === departureId);
  if (!old) return fail("That departure was already taken back. Reload and try again.", 409);
  if (!reason.trim()) return fail("Say why you are taking it back.");
  const id = newId();
  return {
    ok: true,
    change: {
      rejectActions: [],
      insert: {
        departures: [{ ...old, id, qty: 0, final: false, note: reason, recordedBy: persona.id, recordedAt: at, supersedesId: old.id }],
        events: [{ id: newId(), orderId: order.id, type: "departure", sourceType: "departure", sourceId: id, actorId: persona.id, occurredAt: at, summary: `Took back the departure of ${num(old.qty)} pieces on ${dayName(old.date)}: ${reason}` }],
      },
    },
  };
}
