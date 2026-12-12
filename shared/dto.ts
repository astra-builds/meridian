/* The read contracts, shared by the API and the client. Optional fields are the
   ones some roles never receive. */
import { z } from "zod";
import { ROLES, SEVERITIES, STAGE_KEYS } from "./enums.js";

export const Persona = z.strictObject({ id: z.string(), name: z.string(), role: z.enum(ROLES) });
export const Clock = z.strictObject({ date: z.string(), now: z.string() });
export const StageProgress = z.strictObject({ stage: z.enum(STAGE_KEYS), good: z.number(), target: z.number(), pct: z.number() });

export const OrderRow = z.strictObject({
  poNumber: z.string(),
  style: z.string(),
  qty: z.number(),
  buyer: z.string(),
  factory: z.string(),
  exFactoryDate: z.string(),
  stages: z.array(StageProgress),
  /** null until the risk rules have run: never read it as on track. */
  severity: z.enum(SEVERITIES).nullable().optional(),
});

export const Material = z.strictObject({
  poNumber: z.string(),
  item: z.string(),
  colour: z.string().nullable(),
  unit: z.string(),
  supplier: z.string(),
  needBy: z.string(),
  required: z.number(),
  received: z.number(),
  committed: z.number(),
  nextEta: z.string().nullable(),
  shortByNeedBy: z.number(),
});

export const Shipment = z.strictObject({ poNumber: z.string(), route: z.string(), exFactoryDate: z.string(), bookingCutoff: z.string(), etd: z.string() });
export const TimelineEvent = z.strictObject({ id: z.string(), poNumber: z.string(), summary: z.string(), actor: z.string().nullable(), occurredAt: z.string() });
export const Message = z.strictObject({ id: z.string(), sender: z.string(), body: z.string(), sentAt: z.string(), addedBy: z.string(), channel: z.string() });

export const Summary = z.strictObject({
  clock: Clock,
  counts: z.strictObject({ orders: z.number(), dueIn14Days: z.number() }),
  orders: z.array(OrderRow),
  shortMaterials: z.array(Material).optional(),
  shipments: z.array(Shipment),
  activity: z.array(TimelineEvent),
});

export const OrderDetail = z.strictObject({
  clock: Clock,
  order: OrderRow,
  shipment: Shipment.nullable(),
  materials: z.array(Material).optional(),
  messages: z.array(Message).optional(),
  timeline: z.array(TimelineEvent).optional(),
});

export type Summary = z.infer<typeof Summary>;
export type OrderDetail = z.infer<typeof OrderDetail>;
export type OrderRow = z.infer<typeof OrderRow>;
export type Material = z.infer<typeof Material>;
