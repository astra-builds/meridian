/* PLAN §4 data model. Dates are "YYYY-MM-DD", instants are ISO 8601 text,
   all taken from the demo clock, never from the database. */
import { sql } from "drizzle-orm";
import { AnySQLiteColumn, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  ACTION_STATUSES,
  MATERIAL_EVENT_KINDS,
  MATERIAL_EVENT_STATES,
  MESSAGE_CHANNELS,
  MESSAGE_STATUSES,
  PROPOSAL_METHODS,
  PROPOSAL_STATUSES,
  RISK_RULES,
  ROLES,
  SEVERITIES,
  STAGE_KEYS,
  SUPPLIER_KINDS,
} from "../../shared/enums.js";

const id = () => text("id").primaryKey();

export const buyers = sqliteTable("buyers", { id: id(), name: text("name").notNull() });
export const suppliers = sqliteTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind", { enum: SUPPLIER_KINDS }).notNull(),
});
export const factories = sqliteTable("factories", { id: id(), name: text("name").notNull() });
export const lines = sqliteTable("lines", {
  id: id(),
  factoryId: text("factory_id").notNull().references(() => factories.id),
  name: text("name").notNull(),
});

export const personas = sqliteTable("personas", {
  id: id(),
  name: text("name").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  buyerId: text("buyer_id").references(() => buyers.id),
  factoryId: text("factory_id").references(() => factories.id),
});

export const orders = sqliteTable(
  "orders",
  {
    id: id(),
    poNumber: text("po_number").notNull(),
    buyerId: text("buyer_id").notNull().references(() => buyers.id),
    merchandiserId: text("merchandiser_id").notNull().references(() => personas.id),
    factoryId: text("factory_id").notNull().references(() => factories.id),
    style: text("style").notNull(),
    qty: integer("qty").notNull(),
    exFactoryDate: text("ex_factory_date").notNull(),
    shipCutoff: text("ship_cutoff").notNull(),
  },
  (t) => [uniqueIndex("orders_po_number").on(t.poNumber)],
);

export const orderStages = sqliteTable(
  "order_stages",
  {
    orderId: text("order_id").notNull().references(() => orders.id),
    stage: text("stage", { enum: STAGE_KEYS }).notNull(),
    targetQty: integer("target_qty").notNull(),
    plannedStart: text("planned_start").notNull(),
    plannedEnd: text("planned_end").notNull(),
    dailyPlan: integer("daily_plan").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.stage] })],
);

/* Append-only. One original report per order, stage, line and date; a fix is a
   new row whose corrects_id points at the row it replaces. */
export const productionReports = sqliteTable(
  "production_reports",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    stage: text("stage", { enum: STAGE_KEYS }).notNull(),
    lineId: text("line_id").notNull().references(() => lines.id),
    reportDate: text("report_date").notNull(),
    good: integer("good").notNull(),
    reject: integer("reject").notNull().default(0),
    rework: integer("rework").notNull().default(0),
    downtimeMin: integer("downtime_min").notNull().default(0),
    note: text("note"),
    unusualReason: text("unusual_reason"),
    reportedBy: text("reported_by").notNull().references(() => personas.id),
    reportedAt: text("reported_at").notNull(),
    correctsId: text("corrects_id").references((): AnySQLiteColumn => productionReports.id),
  },
  (t) => [
    uniqueIndex("reports_one_original").on(t.orderId, t.stage, t.lineId, t.reportDate).where(sql`corrects_id IS NULL`),
    uniqueIndex("reports_corrected_once").on(t.correctsId),
  ],
);

export const materialRequirements = sqliteTable("material_requirements", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
  item: text("item").notNull(),
  colour: text("colour"),
  unit: text("unit").notNull(),
  requiredQty: real("required_qty").notNull(),
  needBy: text("need_by").notNull(),
  supplierId: text("supplier_id").notNull().references(() => suppliers.id),
});

/* A commitment is a promise; a receipt is stock in hand. */
export const materialEvents = sqliteTable("material_events", {
  id: id(),
  requirementId: text("requirement_id").notNull().references(() => materialRequirements.id),
  kind: text("kind", { enum: MATERIAL_EVENT_KINDS }).notNull(),
  qty: real("qty").notNull(),
  date: text("date").notNull(),
  state: text("state", { enum: MATERIAL_EVENT_STATES }).notNull(),
  sourceType: text("source_type").notNull(),
  sourceId: text("source_id"),
  actorId: text("actor_id").references(() => personas.id),
  recordedAt: text("recorded_at").notNull(),
  supersedesId: text("supersedes_id").references((): AnySQLiteColumn => materialEvents.id),
});

export const shipments = sqliteTable(
  "shipments",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    route: text("route").notNull(),
    vessel: text("vessel").notNull(),
    bookingCutoff: text("booking_cutoff").notNull(),
    etd: text("etd").notNull(),
  },
  (t) => [uniqueIndex("shipments_order").on(t.orderId)],
);

export const shipmentMilestones = sqliteTable("shipment_milestones", {
  id: id(),
  shipmentId: text("shipment_id").notNull().references(() => shipments.id),
  kind: text("kind").notNull(),
  plannedAt: text("planned_at").notNull(),
  actualAt: text("actual_at"),
});

/* Evidence, never truth by itself. Inbound text gets here only because a person
   added it. external_id hashes party, text and date, so a double paste is one row. */
export const messages = sqliteTable(
  "messages",
  {
    id: id(),
    externalId: text("external_id").notNull(),
    channel: text("channel", { enum: MESSAGE_CHANNELS }).notNull(),
    addedBy: text("added_by").notNull().references(() => personas.id),
    direction: text("direction", { enum: ["inbound", "outbound"] }).notNull(),
    partyType: text("party_type", { enum: ["supplier", "buyer"] }).notNull(),
    partyId: text("party_id").notNull(),
    senderName: text("sender_name").notNull(),
    body: text("body").notNull(),
    sentAt: text("sent_at").notNull(),
    orderId: text("order_id").references(() => orders.id),
    status: text("status", { enum: MESSAGE_STATUSES }).notNull(),
  },
  (t) => [uniqueIndex("messages_external_id").on(t.externalId)],
);

export const proposals = sqliteTable("proposals", {
  id: id(),
  messageId: text("message_id").notNull().references(() => messages.id),
  category: text("category").notNull(),
  orderId: text("order_id").references(() => orders.id),
  candidateOrderIds: text("candidate_order_ids", { mode: "json" }).$type<string[]>().notNull(),
  fields: text("fields_json", { mode: "json" }).$type<Record<string, string | number>>().notNull(),
  confidence: real("confidence"),
  method: text("method", { enum: PROPOSAL_METHODS }).notNull(),
  status: text("status", { enum: PROPOSAL_STATUSES }).notNull(),
  reviewedBy: text("reviewed_by").references(() => personas.id),
  reviewedAt: text("reviewed_at"),
});

/* Append-only timeline, audit trail and evidence. */
export const events = sqliteTable(
  "events",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    type: text("type").notNull(),
    summary: text("summary").notNull(),
    data: text("data_json", { mode: "json" }).$type<Record<string, unknown>>(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id"),
    actorId: text("actor_id").references(() => personas.id),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [index("events_order").on(t.orderId, t.occurredAt)],
);

export type RiskReason = { code: string; text: string; evidence: { type: string; id: string } };

/* Derived from raw records after every write; never edited by hand. */
export const risks = sqliteTable(
  "risks",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    rule: text("rule", { enum: RISK_RULES }).notNull(),
    severity: text("severity", { enum: SEVERITIES }).notNull(),
    title: text("title").notNull(),
    reasons: text("reasons_json", { mode: "json" }).$type<RiskReason[]>().notNull(),
    slipDaysLikely: integer("slip_days_likely"),
    slipDaysBest: integer("slip_days_best"),
    slipDaysWorst: integer("slip_days_worst"),
    ownerRole: text("owner_role", { enum: ROLES }).notNull(),
    computedAt: text("computed_at").notNull(),
  },
  (t) => [uniqueIndex("risks_order_rule").on(t.orderId, t.rule)],
);

export const actions = sqliteTable("actions", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
  riskId: text("risk_id"),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  effect: text("effect_json", { mode: "json" }).$type<Record<string, unknown>>(),
  status: text("status", { enum: ACTION_STATUSES }).notNull(),
  requiredRole: text("required_role", { enum: ROLES }).notNull(),
  createdBy: text("created_by").notNull().references(() => personas.id),
  decidedBy: text("decided_by").references(() => personas.id),
  decidedAt: text("decided_at"),
  executedAt: text("executed_at"),
});

/* Model cache and log. Survives a demo reset. */
export const aiCalls = sqliteTable(
  "ai_calls",
  {
    id: id(),
    task: text("task").notNull(),
    inputHash: text("input_hash").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    status: text("status").notNull(),
    latencyMs: integer("latency_ms"),
    output: text("output_json", { mode: "json" }).$type<unknown>(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("ai_calls_lookup").on(t.task, t.model, t.inputHash)],
);

export const settings = sqliteTable("settings", { key: text("key").primaryKey(), value: text("value").notNull() });
