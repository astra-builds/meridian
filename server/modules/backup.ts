/* A whole copy of the company's records, and putting one back. Accounts,
   passwords and sessions are never in it. */
import { promisify } from "node:util";
import { gunzip, gzipSync } from "node:zlib";
import { getTableColumns, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { CONDITION_KINDS } from "../../shared/enums.js";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import { MINUTES_PER_ACTION } from "../domain/clock.js";
import type { Rows } from "../domain/rows.js";
import { loadRows, readSettings } from "./repo.js";

const unzip = promisify(gunzip);

/* Parents before children, so every reference exists when it is needed. */
const TABLES = {
  buyers: s.buyers, suppliers: s.suppliers, factories: s.factories, lines: s.lines, holidays: s.holidays, personas: s.personas, orders: s.orders, orderStages: s.orderStages, orderColours: s.orderColours,
  figures: s.figures, conditions: s.conditions, approvals: s.approvals, dispatchConfirmations: s.dispatchConfirmations, productionReports: s.productionReports, materialRequirements: s.materialRequirements, materialEvents: s.materialEvents,
  shipments: s.shipments, departures: s.departures, actions: s.actions, events: s.events,
} satisfies Record<Exclude<keyof Rows, "settings">, unknown>;
type Name = keyof typeof TABLES;
const NAMES = Object.keys(TABLES) as Name[];

const Backup = z.object({ format: z.literal("meridian-backup"), version: z.literal(1), own: z.boolean(), minutes: z.number().int().min(0).max(1_000_000_000), tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))) });

const IsoDate = z.string().refine(
  (v) => /^20[2-9]\d-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
);
const OptionActionEffect = z.object({
  inputs: z.object({
    option: z.enum(["overtime", "air", "split", "next_vessel"]),
    title: z.string().min(1),
    buyer: z.enum(CONDITION_KINDS).nullable(),
    order: z.string(),
    departures: z.array(z.object({ qty: z.number().int().min(0), how: z.string(), date: IsoDate })).min(1),
    addedCost: z.number().finite().nullable(),
    projected: IsoDate.nullable(),
    figures: z.array(z.string()),
    conditions: z.array(z.string()),
    confirmations: z.array(z.string()),
  }),
  /* Absent in backups made before causes were kept. Days may be below zero; see causes.ts. */
  causes: z.object({
    days: z.number().int().min(0), likely: IsoDate, agreed: IsoDate, cutoff: IsoDate, missesVessel: z.boolean(), other: z.number().int().nullable(),
    shared: z.number().int().nullish(), oursAlone: z.boolean().optional(),
    causes: z.array(z.object({ key: z.string(), side: z.enum(["buyer", "factory"]), title: z.string(), days: z.number().int().nullable(), range: z.object({ low: z.number().int(), high: z.number().int() }).nullish(), facts: z.array(z.object({ text: z.string(), source: z.string(), evidence: z.object({ type: z.string(), id: z.string() }) })) })),
    withoutBuyer: z.object({ likely: IsoDate, days: z.number().int(), makesVessel: z.boolean() }).nullable(),
  }).nullish(),
});
const CostEffect = { cost_request: z.object({ decisionId: z.string().min(1), amount: z.number().int().min(1) }), cost_reply: z.object({ requestId: z.string().min(1), amount: z.number().int().min(0) }) };
const EmailActionEffect = z.object({ decisionId: z.string().min(1), opening: z.string().nullable() });
const DATE_COLUMNS: Partial<Record<Name, Set<string>>> = {
  holidays: new Set(["date"]),
  orders: new Set(["exFactoryDate", "shipCutoff"]),
  orderStages: new Set(["plannedStart", "plannedEnd"]),
  productionReports: new Set(["reportDate"]),
  materialRequirements: new Set(["needBy"]),
  materialEvents: new Set(["date"]),
  shipments: new Set(["bookingCutoff", "etd", "restBy", "nextBookingCutoff", "nextEtd"]),
  departures: new Set(["date"]),
  approvals: new Set(["sentOn", "answerDue", "answeredOn"]),
};

export async function takeBackup(db: Db, now: number) {
  const [rows, { own, minutes }] = [await loadRows(db), await readSettings(db, now)];
  const tables = Object.fromEntries(NAMES.map((name) => [name, rows[name]]));
  return gzipSync(JSON.stringify({ format: "meridian-backup", version: 1, savedAt: new Date(now).toISOString(), own, minutes, tables }));
}

/** What is wrong with the rows of one table, against its columns. */
function wrong(name: Name, rows: Record<string, unknown>[]) {
  const columns = getTableColumns(TABLES[name]) as Record<string, { notNull: boolean; hasDefault: boolean; dataType: string; enumValues?: string[] }>;
  const dates = DATE_COLUMNS[name];
  for (const row of rows) {
    const extra = Object.keys(row).find((key) => !columns[key]);
    if (extra) return `${name} has an unknown column, ${extra}`;
    for (const [key, column] of Object.entries(columns)) {
      const value = row[key];
      if (value == null) {
        if (column.notNull && !column.hasDefault) return `${name} is missing ${key}`;
        continue;
      }
      if (column.dataType !== "json" && typeof value !== column.dataType) return `${name} has a wrong ${key}`;
      if (typeof value === "number" && !Number.isFinite(value)) return `${name} has a wrong ${key}`;
      if (column.enumValues?.length && !column.enumValues.includes(value as string)) return `${name} has an unknown ${key}`;
      if (dates?.has(key) && (typeof value !== "string" || !IsoDate.safeParse(value).success)) return `${name} has a wrong ${key}`;
      if (name === "orders" && key === "qty" && (!Number.isInteger(value) || (value as number) < 1)) return `${name} has a wrong ${key}`;
      if (name === "orderStages" && (key === "dailyPlan" || key === "targetQty") && (!Number.isInteger(value) || (value as number) < 1)) return `${name} has a wrong ${key}`;
      if (name === "orderColours" && key === "qty" && (!Number.isInteger(value) || (value as number) < 1)) return `${name} has a wrong ${key}`;
      if (name === "productionReports" && (key === "good" || key === "reject" || key === "rework") && (value as number) < 0) return `${name} has a wrong ${key}`;
      if (name === "productionReports" && key === "downtimeMin" && ((value as number) < 0 || (value as number) > 1440)) return `${name} has a wrong ${key}`;
      if (name === "materialRequirements" && key === "requiredQty" && (value as number) <= 0) return `${name} has a wrong ${key}`;
      if ((name === "materialEvents" || name === "dispatchConfirmations" || name === "departures") && key === "qty" && (value as number) < 0) return `${name} has a wrong ${key}`;
      if (name === "figures" && key === "value" && (value as number) <= 0) return `${name} has a wrong ${key}`;
    }
    if (name === "events" && row.data != null && (typeof row.data !== "object" || Array.isArray(row.data))) return "events has a wrong data";
    if (name === "actions") {
      if (!["option", "buyer_email", "notice", "cost_request", "cost_reply"].includes(row.kind as string)) return "actions has an unknown kind";
      if (row.kind === "option" && !OptionActionEffect.safeParse(row.effect).success) return "actions has a wrong effect";
      if ((row.kind === "cost_request" || row.kind === "cost_reply") && !CostEffect[row.kind].safeParse(row.effect).success) return "actions has a wrong effect";
      if (row.kind === "buyer_email" && !EmailActionEffect.safeParse(row.effect).success) return "actions has a wrong effect";
    }
  }
  return null;
}

/** Replaces every record with the backup's, or explains why it cannot. */
export async function restoreBackup(db: Db, file: Uint8Array, actorId: string): Promise<string | null> {
  let parsed;
  try {
    parsed = Backup.safeParse(JSON.parse((await unzip(file, { maxOutputLength: 25 * 1024 * 1024 })).toString("utf8")));
  } catch {
    return "That file is not a Meridian backup.";
  }
  if (!parsed.success) return "That file is not a Meridian backup.";
  const { tables, own, minutes } = parsed.data;
  if (Object.keys(tables).some((name) => !(name in TABLES))) return "That backup was made by a different version of Meridian.";
  for (const name of NAMES) {
    const problem = wrong(name, tables[name] ?? []);
    if (problem) return `The backup cannot be used: ${problem}.`;
  }
  /* Whoever restores it has to be able to carry on afterwards. */
  const people = tables.personas ?? [];
  if (!people.some((p) => p.id === actorId && p.role === "manager")) return "You are not a manager in that backup, so you would be locked out.";
  const ids = people.map((p) => p.id as string);

  const chunks = NAMES.flatMap((name) => Array.from({ length: Math.ceil((tables[name]?.length ?? 0) / 200) }, (_, i) => db.insert(TABLES[name]).values(tables[name].slice(i * 200, i * 200 + 200) as never)));
  try {
    await db.batch([
      db.delete(s.actions),
      ...[...NAMES].reverse().filter((name) => name !== "actions").map((name) => db.delete(TABLES[name])),
      db.delete(s.sessions).where(notInArray(s.sessions.personaId, ids)),
      db.delete(s.accounts).where(notInArray(s.accounts.personaId, ids)),
      ...chunks,
      db.delete(s.settings).where(inArray(s.settings.key, ["clock_minutes", "data", "epoch"])),
      /* One step on, and a new epoch, so every open window loads it again. */
      db.insert(s.settings).values([{ key: "clock_minutes", value: String(minutes + MINUTES_PER_ACTION) }, { key: "epoch", value: crypto.randomUUID() }, ...(own ? [{ key: "data", value: "own" }] : [])]),
    ]);
    return null;
  } catch (error) {
    console.error(error);
    return "The backup's records do not fit together, so nothing was changed.";
  }
}
