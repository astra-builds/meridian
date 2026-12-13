/* Every write the product can make, as one checked contract. The server parses
   requests with it and the browser is typed by it. */
import { z } from "zod";
import { CONDITION_KINDS, CONDITION_STATES, FIGURE_NAMES, STAGE_KEYS } from "./enums.js";

const po = z.string().max(20);
const id = z.string().max(120);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.");
const count = z.number().int().min(0).max(10_000_000);
const text = z.string().max(200);

export const ReportDraft = z.strictObject({ stage: z.enum(STAGE_KEYS), lineId: id, reportDate: date, good: z.number(), reject: z.number(), rework: z.number(), downtimeMin: z.number() });

export const Command = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("report"), po, draft: ReportDraft, unusual: text.optional(), correction: text.optional() }),
  z.strictObject({ type: z.literal("promise"), requirementId: id, qty: count.min(1), date, via: z.enum(["phone", "email", "in_person"]), note: text, replaces: id.nullable() }),
  z.strictObject({ type: z.literal("arrival"), requirementId: id, qty: count.min(1), note: text }),
  /* A wrong arrival is replaced by a new record; zero means it never arrived. */
  z.strictObject({ type: z.literal("correct_arrival"), requirementId: id, eventId: id, qty: count, reason: text }),
  z.strictObject({ type: z.literal("reject"), po, reason: text }),
  z.strictObject({ type: z.literal("figure"), po, name: z.enum(FIGURE_NAMES), colour: z.string().max(40), value: z.number().positive().max(1_000_000) }),
  z.strictObject({ type: z.literal("condition"), po, kind: z.enum(CONDITION_KINDS), state: z.enum(CONDITION_STATES) }),
  z.strictObject({ type: z.literal("ready"), po, quantities: z.record(z.string().max(40), count) }),
  z.strictObject({ type: z.literal("decision"), po, option: z.enum(["overtime", "air", "split", "next_vessel"]) }),
  /* seen is the text the person read; the server composes its own and both must match. */
  z.strictObject({ type: z.literal("email"), po, opening: z.string().max(700).nullable(), seen: z.string().max(4000) }),
]);
export type Command = z.infer<typeof Command>;
export type AiMode = "live" | "cached" | "off";
export const AiModeBody = z.strictObject({ mode: z.enum(["live", "cached", "off"]) });
export const AiBody = z.strictObject({ po });
export type AiSource = "model" | "cache" | "fallback";
