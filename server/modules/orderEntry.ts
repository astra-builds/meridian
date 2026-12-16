/* Creating and editing an order. An edit replaces the plan and logs what
   changed, with the earlier form kept in the event. */
import type { Command, OrderForm } from "../../shared/commands.js";
import { calendarOf } from "../domain/calendar.js";
import { dayName, num } from "../domain/format.js";
import { requiredQty } from "../domain/materials.js";
import { checkOrderForm, fingerprint, orderToForm } from "../domain/orderForm.js";
import { can, may, type Persona } from "../domain/permissions.js";
import { stageEnd } from "../domain/plan.js";
import { current } from "../domain/history.js";
import type { Rows } from "../domain/rows.js";
import { shippingOf } from "../domain/shipping.js";
import { fail, type Change, type Context, type Outcome } from "./outcome.js";

export function saveOrder(rows: Rows, persona: Persona, command: Extract<Command, { type: "order_create" | "order_edit" }>, { today, at, newId }: Context): Outcome {
  if (!may(persona, "edit_orders")) return fail("Your role cannot enter orders.", 403);
  const existing = command.type === "order_edit" ? (rows.orders.find((o) => o.poNumber === command.po) ?? null) : null;
  if (command.type === "order_edit" && (!existing || !can(persona, "edit_orders", existing))) return fail("Order not found.", 404);
  if (existing && shippingOf(rows, existing).closed) return fail("This order has shipped and is closed.", 409);
  const before = existing ? orderToForm(rows, existing) : null;
  if (command.type === "order_edit" && fingerprint(command.was) !== fingerprint(before)) return fail("Someone changed this order while you were editing. Reopen it and try again.", 409);

  const form = command.order;
  const errors = checkOrderForm(rows, persona, form, existing, today);
  if (errors.length) return fail(errors[0]);
  if (before && fingerprint(before) === fingerprint(form)) return fail("Nothing was changed.");

  const orderId = existing?.id ?? newId();
  const { shipment } = form;
  const materials = form.materials.map((m) => ({ row: { id: m.id ?? newId(), orderId, item: m.item, colour: m.colour, unit: m.unit, requiredQty: m.required, neededFor: m.neededFor, needBy: m.needBy, supplierId: m.supplierId, chosenBy: m.chosenBy }, promised: m.promised }));
  const figures = current(rows.figures.filter((f) => f.orderId === orderId && f.name === "fabric_per_piece"));
  const change: Change = {
    rejectActions: [],
    order: {
      order: { id: orderId, poNumber: form.poNumber, buyerId: form.buyerId, merchandiserId: form.merchandiserId, factoryId: form.factoryId, style: form.style, qty: form.qty, exFactoryDate: form.exFactoryDate, shipCutoff: shipment.rest?.by ?? shipment.cutoff },
      stages: form.stages.map((s) => ({ orderId, stage: s.stage, targetQty: form.qty, plannedStart: s.start, plannedEnd: stageEnd(calendarOf(rows), s.start, form.qty, s.daily), dailyPlan: s.daily })),
      colours: form.colours.map((c) => ({ orderId, colour: c.colour, qty: c.qty })),
      shipment: {
        id: rows.shipments.find((s) => s.orderId === orderId)?.id ?? newId(), orderId, mode: shipment.mode, restQty: shipment.rest?.qty ?? null, restBy: shipment.rest?.by ?? null, route: shipment.route, vessel: shipment.vessel, bookingCutoff: shipment.cutoff, etd: shipment.etd,
        nextVessel: shipment.next?.vessel ?? null, nextBookingCutoff: shipment.next?.cutoff ?? null, nextEtd: shipment.next?.etd ?? null,
      },
      materials: materials.map((m) => m.row),
      removedMaterials: (before?.materials ?? []).flatMap((m) => (form.materials.some((x) => x.id === m.id) ? [] : m.id!)),
    },
    insert: {
      /* Fabric per piece is an entered figure, so a change keeps the old one. */
      figures: form.colours.flatMap((c) => {
        const old = figures.find((f) => f.colour === c.colour);
        return old?.value === c.perPiece ? [] : [{ id: newId(), orderId, name: "fabric_per_piece" as const, colour: c.colour, value: c.perPiece, enteredBy: persona.id, enteredAt: at, supersedesId: old?.id ?? null }];
      }),
      materialEvents: materials.flatMap(({ row, promised }) => {
        const colour = form.colours.find((c) => c.colour === row.colour);
        return promised ? [{ id: newId(), requirementId: row.id, kind: "commitment" as const, qty: requiredQty(row.requiredQty, colour?.qty, colour?.perPiece), date: promised, state: "confirmed" as const, sourceType: "purchase_order", note: null, actorId: persona.id, recordedAt: at, supersedesId: null }] : [];
      }),
      events: [{
        id: newId(), orderId, type: "order", sourceType: "order", sourceId: orderId, actorId: persona.id, occurredAt: at,
        summary: before ? `Order changed: ${differences(rows, before, form).join("; ")}` : `Order created: ${num(form.qty)} ${form.style} for ${rows.buyers.find((b) => b.id === form.buyerId)!.name}`,
        data: before ? { before } : null,
      }],
    },
  };
  return { ok: true, change };
}

/** What changed, in words for the timeline. */
function differences(rows: Rows, a: OrderForm, b: OrderForm): string[] {
  const out: string[] = [];
  const say = (label: string, from: string, to: string) => {
    if (from !== to) out.push(`${label} ${from} → ${to}`);
  };
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? "unknown";
  say("PO", a.poNumber, b.poNumber);
  say("buyer", name(rows.buyers, a.buyerId), name(rows.buyers, b.buyerId));
  say("merchandiser", name(rows.personas, a.merchandiserId), name(rows.personas, b.merchandiserId));
  say("factory", name(rows.factories, a.factoryId), name(rows.factories, b.factoryId));
  say("style", a.style, b.style);
  say("pieces", num(a.qty), num(b.qty));
  say("ex-factory", dayName(a.exFactoryDate), dayName(b.exFactoryDate));
  say("vessel cut-off", dayName(a.shipment.cutoff), dayName(b.shipment.cutoff));
  say("departure", dayName(a.shipment.etd), dayName(b.shipment.etd));
  if (fingerprint(a.colours) !== fingerprint(b.colours)) out.push(`colours now ${b.colours.map((c) => `${c.colour} ${num(c.qty)}`).join(", ") || "none"}`);
  for (const m of b.materials) {
    const old = a.materials.find((x) => x.id && x.id === m.id);
    if (old) say(`${m.item}${m.colour ? ` (${m.colour})` : ""}, supplier chosen by`, old.chosenBy, m.chosenBy);
  }
  if (fingerprint(a.materials) !== fingerprint(b.materials)) out.push("materials");
  if (fingerprint(a.stages) !== fingerprint(b.stages)) out.push("production plan");
  return out.length ? out : ["shipment details"];
}
