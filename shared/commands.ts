/* Every write the product can make, as one checked contract. The server parses
   requests with it and the browser is typed by it. */
import { z } from "zod";
import { CHOOSERS, CONDITION_KINDS, CONDITION_STATES, DOWNTIME_REASONS, FIGURE_NAMES, ROLES, SHIP_MODES, STAGE_KEYS, SUPPLIER_KINDS } from "./enums.js";

const po = z.string().max(20);
const id = z.string().max(120);
/* A real calendar day, in a range that keeps day-by-day calculations short. */
const date = z.string().refine((s) => /^20[2-9]\d-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "Enter a valid date.");
const count = z.number().int().min(0).max(10_000_000);
const text = z.string().max(200);

const name = z.string().trim().min(1, "Enter a name.").max(60);

/* One order as a person enters it. A material with no required quantity is the
   main fabric of its colour: the need is pieces × fabric per piece. */
export const OrderForm = z.strictObject({
  poNumber: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/, "A PO number uses letters, digits, dots and dashes."),
  buyerId: id,
  merchandiserId: id,
  factoryId: id,
  style: name,
  qty: z.number().int().min(1).max(1_000_000),
  exFactoryDate: date,
  colours: z.array(z.strictObject({ colour: z.string().trim().min(1).max(40), qty: z.number().int().min(1).max(1_000_000), perPiece: z.number().positive().max(1000) })).max(20),
  materials: z.array(z.strictObject({
    id: id.nullable(),
    item: name,
    colour: z.string().max(40).nullable(),
    unit: z.string().trim().min(1).max(10),
    required: z.number().positive().max(10_000_000).nullable(),
    neededFor: z.enum(STAGE_KEYS),
    needBy: date,
    supplierId: id,
    chosenBy: z.enum(CHOOSERS).default("factory"),
    /* Only for a new material: the date already agreed with the supplier. */
    promised: date.nullable(),
  })).max(40),
  stages: z.array(z.strictObject({ stage: z.enum(STAGE_KEYS), start: date, daily: z.number().int().min(1).max(1_000_000) })).length(STAGE_KEYS.length),
  shipment: z.strictObject({
    route: name,
    vessel: name,
    cutoff: date,
    etd: date,
    /* Set when an agreed plan is booked, and carried through an edit unchanged. */
    mode: z.enum(SHIP_MODES),
    rest: z.strictObject({ qty: z.number().int().min(1), by: date }).nullable(),
    next: z.strictObject({ vessel: name, cutoff: date, etd: date }).nullable(),
  }),
});
export type OrderForm = z.infer<typeof OrderForm>;

/* The company's own lists. A null id adds one; otherwise it is renamed. */
export const SetupRecord = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("buyer"), id: id.nullable(), name }),
  z.strictObject({ kind: z.literal("supplier"), id: id.nullable(), name, supplies: z.enum(SUPPLIER_KINDS) }),
  z.strictObject({ kind: z.literal("factory"), id: id.nullable(), name, sewingLines: z.number().int().min(0).max(60) }),
  z.strictObject({ kind: z.literal("line"), id: id.nullable(), name, factoryId: id, stage: z.enum(STAGE_KEYS) }),
  z.strictObject({ kind: z.literal("holiday"), id: id.nullable(), name, date }),
  z.strictObject({ kind: z.literal("person"), id: id.nullable(), name, role: z.enum(ROLES), factoryId: id.nullable() }),
]);
export type SetupRecord = z.infer<typeof SetupRecord>;
export const SETUP_KINDS = ["buyer", "supplier", "factory", "line", "person", "holiday"] as const;

export const ReportDraft = z.strictObject({ stage: z.enum(STAGE_KEYS), lineId: id, reportDate: date, good: z.number().finite().max(10_000_000), reject: z.number().finite().max(10_000_000), rework: z.number().finite().max(10_000_000), downtimeMin: z.number().finite().max(10_000_000) });

export const Command = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("report"), po, draft: ReportDraft, stopped: z.enum(DOWNTIME_REASONS).optional(), unusual: text.optional(), correction: text.optional() }),
  z.strictObject({ type: z.literal("promise"), requirementId: id, qty: count.min(1), date, via: z.enum(["phone", "message", "email", "in_person"]), note: z.string().max(500), replaces: id.nullable() }),
  z.strictObject({ type: z.literal("arrival"), requirementId: id, qty: count.min(1), note: z.string().max(500) }),
  /* A wrong arrival is replaced by a new record; zero means it never arrived. */
  z.strictObject({ type: z.literal("correct_arrival"), requirementId: id, eventId: id, qty: count, reason: text }),
  z.strictObject({ type: z.literal("reject"), po, reason: text }),
  z.strictObject({ type: z.literal("figure"), po, name: z.enum(FIGURE_NAMES), colour: z.string().max(40), value: z.number().positive().max(1_000_000) }),
  z.strictObject({ type: z.literal("condition"), po, kind: z.enum(CONDITION_KINDS), state: z.enum(CONDITION_STATES) }),
  /* Something the buyer must approve. With replaces, the answer to one already recorded. */
  z.strictObject({ type: z.literal("approval"), po, item: name, sentOn: date, answerDue: date, answeredOn: date.nullable(), replaces: id.nullable() }),
  /* seen is the text the person read, so a figure that moved is never approved unread. */
  z.strictObject({ type: z.literal("cost_request"), po, amount: z.number().int().min(1).max(100_000_000), seen: z.string().max(6000) }),
  /* Telling the buyer early that an order may be late. No cost and no request. */
  z.strictObject({ type: z.literal("notice"), po, seen: z.string().max(6000) }),
  z.strictObject({ type: z.literal("cost_reply"), po, amount: z.number().int().min(0).max(100_000_000), note: text }),
  z.strictObject({ type: z.literal("ready"), po, quantities: z.record(z.string().max(40), count) }),
  z.strictObject({ type: z.literal("decision"), po, option: z.enum(["overtime", "air", "split", "next_vessel"]) }),
  /* seen is the text the person read; the server composes its own and both must match. */
  z.strictObject({ type: z.literal("email"), po, opening: z.string().max(700).nullable(), seen: z.string().max(4000) }),
  /* The buyer's answer. Agreed books the approved plan; refused sends the order back to the manager. */
  z.strictObject({ type: z.literal("settle"), po, agreed: z.boolean(), date: date.nullable(), note: text }),
  z.strictObject({ type: z.literal("ship"), po, qty: count.min(1), mode: z.enum(SHIP_MODES), date, final: z.boolean(), note: text }),
  z.strictObject({ type: z.literal("undo_ship"), po, departureId: id, reason: text }),
  z.strictObject({ type: z.literal("order_create"), order: OrderForm }),
  /* was is the form as it was opened, so an edit cannot undo someone else's. */
  z.strictObject({ type: z.literal("order_edit"), po, order: OrderForm, was: z.unknown() }),
  z.strictObject({ type: z.literal("setup"), record: SetupRecord }),
  z.strictObject({ type: z.literal("remove"), kind: z.enum(SETUP_KINDS), id }),
]);
export type Command = z.infer<typeof Command>;
export type AiMode = "live" | "cached" | "off";
export const AiModeBody = z.strictObject({ mode: z.enum(["live", "cached", "off"]) });
/* Replacing a company's own records has to be asked for in words. */
export const ConfirmBody = z.object({ confirm: z.literal("delete my data") });
export const AiBody = z.strictObject({ po });
/* A supplier's words, pasted against the material they are about. */
export const ReadNoteBody = z.strictObject({ requirementId: id, note: z.string().trim().min(1, "Paste the note first.").max(500, "Keep the note under 500 characters.") });
/* A photo of a delivery slip, sent against the material it is for. It is not kept. */
export const ReadSlipBody = z.strictObject({ requirementId: id, image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, "Send a JPEG, PNG or WebP photo.") });
export type AiSource = "model" | "cache" | "fallback";
