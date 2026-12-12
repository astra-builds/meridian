/* Reads. Everything starts from the orders a persona may see. */
import { desc, eq, inArray } from "drizzle-orm";
import type { OrderDetail, OrderRow, Summary } from "../../shared/dto.js";
import type { Severity } from "../../shared/enums.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import { addDays } from "../domain/calendar.js";
import { DEMO_TODAY, START_MINUTES, instant } from "../domain/clock.js";
import { current } from "../domain/history.js";
import { coverage, requiredQty } from "../domain/materials.js";
import { Persona, canSeeOrder } from "../domain/permissions.js";
import { stageProgress } from "../domain/progress.js";

const RANK: Record<Severity, number> = { at_risk: 0, watch: 1, on_track: 2 };

async function clock(db: Db) {
  const row = await db.query.settings.findFirst({ where: eq(s.settings.key, "clock_minutes") });
  return { date: DEMO_TODAY, now: instant(DEMO_TODAY, Number(row?.value ?? START_MINUTES)) };
}

async function scopedOrders(db: Db, persona: Persona, poNumber?: string) {
  const all = await db.select().from(s.orders).where(poNumber ? eq(s.orders.poNumber, poNumber) : undefined).orderBy(s.orders.exFactoryDate, s.orders.poNumber);
  return all.filter((o) => canSeeOrder(persona, o));
}

type Order = Awaited<ReturnType<typeof scopedOrders>>[number];

async function orderRows(db: Db, orders: Order[]): Promise<OrderRow[]> {
  const ids = orders.map((o) => o.id);
  const [buyers, factories, stages, reports, risks] = await Promise.all([
    db.select().from(s.buyers),
    db.select().from(s.factories),
    db.select().from(s.orderStages).where(inArray(s.orderStages.orderId, ids)),
    db.select().from(s.productionReports).where(inArray(s.productionReports.orderId, ids)),
    db.select().from(s.risks).where(inArray(s.risks.orderId, ids)),
  ]);
  return orders.map((o) => {
    const worst = risks.filter((r) => r.orderId === o.id).map((r) => r.severity).sort((a, b) => RANK[a] - RANK[b])[0];
    return {
      poNumber: o.poNumber,
      style: o.style,
      qty: o.qty,
      buyer: buyers.find((b) => b.id === o.buyerId)!.name,
      factory: factories.find((f) => f.id === o.factoryId)!.name,
      exFactoryDate: o.exFactoryDate,
      stages: stageProgress(stages.filter((x) => x.orderId === o.id), reports.filter((x) => x.orderId === o.id)),
      severity: worst ?? null,
    };
  });
}

export const listOrders = async (db: Db, persona: Persona) => orderRows(db, await scopedOrders(db, persona));

async function materials(db: Db, orders: Order[]) {
  const rows = await db
    .select({ req: s.materialRequirements, supplier: s.suppliers.name })
    .from(s.materialRequirements)
    .innerJoin(s.suppliers, eq(s.suppliers.id, s.materialRequirements.supplierId))
    .where(inArray(s.materialRequirements.orderId, orders.map((o) => o.id)));
  const events = await db.select().from(s.materialEvents).where(inArray(s.materialEvents.requirementId, rows.map((r) => r.req.id)));
  const ids = orders.map((o) => o.id);
  const colours = await db.select().from(s.orderColours).where(inArray(s.orderColours.orderId, ids));
  const figures = current(await db.select().from(s.figures).where(inArray(s.figures.orderId, ids)));
  return rows.map(({ req, supplier }) => {
    const pieces = colours.find((c) => c.orderId === req.orderId && c.colour === req.colour)?.qty;
    const perPiece = figures.find((f) => f.orderId === req.orderId && f.name === "fabric_per_piece" && f.colour === req.colour)?.value;
    const required = requiredQty(req.requiredQty, pieces, perPiece);
    return {
      poNumber: orders.find((o) => o.id === req.orderId)!.poNumber,
      item: req.item,
      colour: req.colour,
      unit: req.unit,
      supplier,
      needBy: req.needBy,
      required,
      ...coverage(required, req.needBy, events.filter((e) => e.requirementId === req.id)),
    };
  });
}

async function shipments(db: Db, orders: Order[]) {
  const rows = await db.select().from(s.shipments).where(inArray(s.shipments.orderId, orders.map((o) => o.id)));
  return orders.flatMap((o) => rows.filter((r) => r.orderId === o.id).map((r) => ({ poNumber: o.poNumber, route: r.route, exFactoryDate: o.exFactoryDate, bookingCutoff: r.bookingCutoff, etd: r.etd })));
}

async function timeline(db: Db, orders: Order[], limit: number) {
  const rows = await db
    .select({ event: s.events, actor: s.personas.name })
    .from(s.events)
    .leftJoin(s.personas, eq(s.personas.id, s.events.actorId))
    .where(inArray(s.events.orderId, orders.map((o) => o.id)))
    .orderBy(desc(s.events.occurredAt))
    .limit(limit);
  return rows.map(({ event, actor }) => ({ id: event.id, poNumber: orders.find((o) => o.id === event.orderId)!.poNumber, summary: event.summary, actor, occurredAt: event.occurredAt }));
}

export async function summary(db: Db, persona: Persona): Promise<Summary> {
  const orders = await scopedOrders(db, persona);
  const soon = addDays(DEMO_TODAY, 14);
  return {
    clock: await clock(db),
    counts: { orders: orders.length, dueIn14Days: orders.filter((o) => o.exFactoryDate <= soon).length },
    orders: await orderRows(db, orders),
    shortMaterials: (await materials(db, orders)).filter((m) => m.shortByNeedBy > 0),
    shipments: await shipments(db, orders),
    activity: await timeline(db, orders, 8),
  };
}

/** null for an order that does not exist or is out of scope: the two look alike. */
export async function orderDetail(db: Db, persona: Persona, poNumber: string): Promise<OrderDetail | null> {
  const orders = await scopedOrders(db, persona, poNumber);
  if (!orders.length) return null;
  const [order] = await orderRows(db, orders);
  const [shipment] = await shipments(db, orders);
  return {
    clock: await clock(db),
    order,
    shipment: shipment ?? null,
    materials: await materials(db, orders),
    timeline: await timeline(db, orders, 50),
  };
}
