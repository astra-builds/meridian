/* A whole copy of the company's records, and putting one back. Accounts,
   passwords and sessions are never in it. */
import { gunzipSync, gzipSync } from "node:zlib";
import { getTableColumns, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import * as s from "../db/schema.js";
import { MINUTES_PER_ACTION } from "../domain/clock.js";
import type { Rows } from "../domain/rows.js";
import { loadRows, readSettings } from "./repo.js";

/* Parents before children, so every reference exists when it is needed. */
const TABLES = {
  buyers: s.buyers, suppliers: s.suppliers, factories: s.factories, lines: s.lines, holidays: s.holidays, personas: s.personas, orders: s.orders, orderStages: s.orderStages, orderColours: s.orderColours,
  figures: s.figures, conditions: s.conditions, dispatchConfirmations: s.dispatchConfirmations, productionReports: s.productionReports, materialRequirements: s.materialRequirements, materialEvents: s.materialEvents,
  shipments: s.shipments, departures: s.departures, actions: s.actions, events: s.events,
} satisfies Record<Exclude<keyof Rows, "settings">, unknown>;
type Name = keyof typeof TABLES;
const NAMES = Object.keys(TABLES) as Name[];

const Backup = z.object({ format: z.literal("meridian-backup"), version: z.literal(1), own: z.boolean(), minutes: z.number().int().min(0), tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))) });

export async function takeBackup(db: Db, now: number) {
  const [rows, { own, minutes }] = [await loadRows(db), await readSettings(db, now)];
  const tables = Object.fromEntries(NAMES.map((name) => [name, rows[name]]));
  return gzipSync(JSON.stringify({ format: "meridian-backup", version: 1, savedAt: new Date(now).toISOString(), own, minutes, tables }));
}

/** What is wrong with the rows of one table, against its columns. */
function wrong(name: Name, rows: Record<string, unknown>[]) {
  const columns = getTableColumns(TABLES[name]) as Record<string, { notNull: boolean; hasDefault: boolean; dataType: string; enumValues?: string[] }>;
  for (const row of rows) {
    const extra = Object.keys(row).find((key) => !columns[key]);
    if (extra) return `${name} has an unknown column, ${extra}`;
    for (const [key, column] of Object.entries(columns)) {
      const value = row[key];
      if (value == null) {
        if (column.notNull && !column.hasDefault) return `${name} is missing ${key}`;
      } else if (column.dataType !== "json" && typeof value !== column.dataType) return `${name} has a wrong ${key}`;
      else if (column.enumValues?.length && !column.enumValues.includes(value as string)) return `${name} has an unknown ${key}`;
    }
  }
  return null;
}

/** Replaces every record with the backup's, or explains why it cannot. */
export async function restoreBackup(db: Db, file: Uint8Array, actorId: string): Promise<string | null> {
  let parsed;
  try {
    parsed = Backup.safeParse(JSON.parse(gunzipSync(file, { maxOutputLength: 200 * 1024 * 1024 }).toString("utf8")));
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

  const chunks = NAMES.flatMap((name) => Array.from({ length: Math.ceil((tables[name]?.length ?? 0) / 50) }, (_, i) => db.insert(TABLES[name]).values(tables[name].slice(i * 50, i * 50 + 50) as never)));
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
