/* The data model. Dates are "YYYY-MM-DD", instants are ISO 8601 text,
   all taken from the demo clock, never from the database. */
import { sql } from "drizzle-orm";
import { AnySQLiteColumn, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  ACTION_STATUSES,
  CHOOSERS,
  CONDITION_KINDS,
  CONDITION_STATES,
  FIGURE_NAMES,
  MATERIAL_EVENT_KINDS,
  MATERIAL_EVENT_STATES,
  ROLES,
  SHIP_MODES,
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
  stage: text("stage", { enum: STAGE_KEYS }).notNull().default("sewing"),
  name: text("name").notNull(),
});

/* Days off besides Fridays. */
export const holidays = sqliteTable("holidays", { id: id(), date: text("date").notNull(), name: text("name").notNull() }, (t) => [uniqueIndex("holidays_date").on(t.date)]);

export const personas = sqliteTable("personas", {
  id: id(),
  name: text("name").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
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
    correctionReason: text("correction_reason"),
    reportedBy: text("reported_by").notNull().references(() => personas.id),
    reportedAt: text("reported_at").notNull(),
    correctsId: text("corrects_id").references((): AnySQLiteColumn => productionReports.id),
  },
  (t) => [
    uniqueIndex("reports_one_original").on(t.orderId, t.stage, t.lineId, t.reportDate).where(sql`corrects_id IS NULL`),
    uniqueIndex("reports_corrected_once").on(t.correctsId),
    index("reports_order").on(t.orderId),
  ],
);

export const materialRequirements = sqliteTable("material_requirements", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
  item: text("item").notNull(),
  colour: text("colour"),
  unit: text("unit").notNull(),
  /* Null for fabric cut per colour: it is computed from pieces × fabric per piece. */
  requiredQty: real("required_qty"),
  /* The stage that cannot go on without it: fabric for cutting, trims for sewing, cartons for packing. */
  neededFor: text("needed_for", { enum: STAGE_KEYS }).notNull().default("cutting"),
  needBy: text("need_by").notNull(),
  supplierId: text("supplier_id").notNull().references(() => suppliers.id),
  chosenBy: text("chosen_by", { enum: CHOOSERS }).notNull().default("factory"),
}, (t) => [index("material_requirements_order").on(t.orderId)]);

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
  note: text("note"),
  supersedesId: text("supersedes_id").references((): AnySQLiteColumn => materialEvents.id),
}, (t) => [uniqueIndex("material_events_superseded_once").on(t.supersedesId), index("material_events_requirement").on(t.requirementId)]);

export const shipments = sqliteTable(
  "shipments",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    /* How the order is booked now. With rest_qty, that many pieces fly by rest_by
       and the others keep the vessel. */
    mode: text("mode", { enum: SHIP_MODES }).notNull().default("sea"),
    restQty: integer("rest_qty"),
    restBy: text("rest_by"),
    route: text("route").notNull(),
    vessel: text("vessel").notNull(),
    bookingCutoff: text("booking_cutoff").notNull(),
    etd: text("etd").notNull(),
    nextVessel: text("next_vessel"),
    nextBookingCutoff: text("next_booking_cutoff"),
    nextEtd: text("next_etd"),
  },
  (t) => [uniqueIndex("shipments_order").on(t.orderId)],
);

/* What has left the factory. Append-only: a wrong entry is replaced by one with
   zero pieces. final closes the order, even if it is a little short. */
export const departures = sqliteTable(
  "departures",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    qty: integer("qty").notNull(),
    mode: text("mode", { enum: SHIP_MODES }).notNull(),
    date: text("date").notNull(),
    final: integer("final", { mode: "boolean" }).notNull(),
    note: text("note"),
    recordedBy: text("recorded_by").notNull().references(() => personas.id),
    recordedAt: text("recorded_at").notNull(),
    supersedesId: text("supersedes_id").references((): AnySQLiteColumn => departures.id),
  },
  (t) => [index("departures_order").on(t.orderId), uniqueIndex("departures_superseded_once").on(t.supersedesId)],
);

/* Pieces per colour, as written on the PO. */
export const orderColours = sqliteTable(
  "order_colours",
  {
    orderId: text("order_id").notNull().references(() => orders.id),
    colour: text("colour").notNull(),
    qty: integer("qty").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.colour] })],
);

/* The three tables below are append-only. The first row of a chain has no
   supersedes_id; each change points at the row it replaces. */

/* A rate, price, weight or hours figure. colour is "" when it applies to the order. */
export const figures = sqliteTable(
  "figures",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    name: text("name", { enum: FIGURE_NAMES }).notNull(),
    colour: text("colour").notNull().default(""),
    value: real("value").notNull(),
    enteredBy: text("entered_by").notNull().references(() => personas.id),
    enteredAt: text("entered_at").notNull(),
    supersedesId: text("supersedes_id").references((): AnySQLiteColumn => figures.id),
  },
  (t) => [
    uniqueIndex("figures_one_original").on(t.orderId, t.name, t.colour).where(sql`supersedes_id IS NULL`),
    uniqueIndex("figures_superseded_once").on(t.supersedesId),
  ],
);

/* What a split or later shipment depends on. No row means unknown. */
export const conditions = sqliteTable(
  "conditions",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    kind: text("kind", { enum: CONDITION_KINDS }).notNull(),
    state: text("state", { enum: CONDITION_STATES }).notNull(),
    note: text("note"),
    recordedBy: text("recorded_by").notNull().references(() => personas.id),
    recordedAt: text("recorded_at").notNull(),
    supersedesId: text("supersedes_id").references((): AnySQLiteColumn => conditions.id),
  },
  (t) => [
    uniqueIndex("conditions_one_original").on(t.orderId, t.kind).where(sql`supersedes_id IS NULL`),
    uniqueIndex("conditions_superseded_once").on(t.supersedesId),
  ],
);

/* What the buyer has to approve, and when they answered. A null answered_on means
   still waiting. Append-only, like the tables above. */
export const approvals = sqliteTable(
  "approvals",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    item: text("item").notNull(),
    sentOn: text("sent_on").notNull(),
    answerDue: text("answer_due").notNull(),
    answeredOn: text("answered_on"),
    recordedBy: text("recorded_by").notNull().references(() => personas.id),
    recordedAt: text("recorded_at").notNull(),
    supersedesId: text("supersedes_id").references((): AnySQLiteColumn => approvals.id),
  },
  (t) => [index("approvals_order").on(t.orderId), uniqueIndex("approvals_superseded_once").on(t.supersedesId)],
);

/* The floor's forecast of what can be dispatched by the cutoff, per colour. */
export const dispatchConfirmations = sqliteTable(
  "dispatch_confirmations",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    colour: text("colour").notNull(),
    qty: integer("qty").notNull(),
    confirmedBy: text("confirmed_by").notNull().references(() => personas.id),
    confirmedAt: text("confirmed_at").notNull(),
    supersedesId: text("supersedes_id").references((): AnySQLiteColumn => dispatchConfirmations.id),
  },
  (t) => [
    uniqueIndex("dispatch_one_original").on(t.orderId, t.colour).where(sql`supersedes_id IS NULL`),
    uniqueIndex("dispatch_superseded_once").on(t.supersedesId),
  ],
);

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

export const actions = sqliteTable("actions", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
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

/* Sign-in. These tables are never part of a backup or sent to a browser.
   person ids are not references: an account outlives a reset of the records. */
export const accounts = sqliteTable(
  "accounts",
  {
    personaId: text("persona_id").primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    /** Set with a temporary password: nothing works until it is replaced. */
    mustChange: integer("must_change", { mode: "boolean" }).notNull(),
    disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [uniqueIndex("accounts_username").on(t.username)],
);
/* Only a hash of each session's token is kept, so a leaked table signs nobody in. */
export const sessions = sqliteTable("sessions", { tokenHash: text("token_hash").primaryKey(), personaId: text("persona_id").notNull(), expiresAt: integer("expires_at").notNull() });
export const signInAttempts = sqliteTable("sign_in_attempts", { id: id(), username: text("username").notNull(), ip: text("ip").notNull(), at: integer("at").notNull() }, (t) => [index("sign_in_attempts_at").on(t.at)]);
