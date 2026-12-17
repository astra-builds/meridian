/* Writes the scenario into the database. */
import { eq, ne, notInArray } from "drizzle-orm";
import { calendarOf } from "../domain/calendar.js";
import { START_MINUTES, dhakaNow } from "../domain/clock.js";
import { AI_CACHE } from "./ai-cache.js";
import type { Db } from "./client.js";
import { withPast } from "./past.js";
import { buildSeed } from "./scenario.js";
import * as s from "./schema.js";

export { buildSeed };

const tables = [s.actions, s.events, s.departures, s.figures, s.conditions, s.approvals, s.dispatchConfirmations, s.orderColours, s.shipments, s.materialEvents, s.materialRequirements, s.productionReports, s.orderStages, s.orders, s.personas, s.lines, s.factories, s.suppliers, s.buyers, s.holidays];

/** Clears every record. The AI mode is a setting, not a record, so it stays here. */
const clear = (db: Db) => [...tables.map((table) => db.delete(table)), db.delete(s.settings).where(ne(s.settings.key, "ai_mode"))];
/** A new epoch tells every open window that the data was replaced. */
const newEpoch = (db: Db) => db.insert(s.settings).values({ key: "epoch", value: crypto.randomUUID() });

/** After a wipe, only people who still exist keep their sign-in. The manager who
    did it becomes the one manager, so nobody locks themselves out. */
const keepAccounts = (db: Db, ids: string[], actorId = "manager") => [
  ...(actorId === "manager"
    ? []
    : [s.accounts, s.sessions].flatMap((t) => [db.delete(t).where(eq(t.personaId, "manager")), db.update(t).set({ personaId: "manager" }).where(eq(t.personaId, actorId))])),
  db.delete(s.sessions).where(notInArray(s.sessions.personaId, ids)),
  db.delete(s.accounts).where(notInArray(s.accounts.personaId, ids)),
];

/* National days with a fixed date. Eid and the other moon-based ones move every
   year, so the manager adds those. */
const NATIONAL: [string, string][] = [["02-21", "Language Martyrs' Day"], ["03-26", "Independence Day"], ["04-14", "Bengali New Year"], ["05-01", "May Day"], ["12-16", "Victory Day"]];

/** Leaves one manager and the fixed national holidays: a company starting with its own records. */
export async function emptyDb(db: Db, now = Date.now(), actor = { id: "manager", name: "Manager" }) {
  const { today } = dhakaNow(now);
  const year = Number(today.slice(0, 4));
  const holidays = NATIONAL.map(([day, name]) => {
    const date = `${year}-${day}` >= today ? `${year}-${day}` : `${year + 1}-${day}`;
    return { id: `holiday-${date}`, date, name };
  });
  const [first, ...rest] = clear(db);
  await db.batch([
    first,
    ...rest,
    db.insert(s.personas).values({ id: "manager", name: actor.name, role: "manager", factoryId: null }),
    ...keepAccounts(db, ["manager"], actor.id),
    db.insert(s.holidays).values(holidays),
    db.insert(s.settings).values([{ key: "clock_minutes", value: String(START_MINUTES) }, { key: "data", value: "own" }]),
    newEpoch(db),
  ]);
}

/** Restores the scenario, the clock and the AI mode it starts in. The AI cache (ai_calls) is left alone. */
export async function seedDb(db: Db, actorId?: string) {
  const rows = withPast(buildSeed());
  if (rows.productionReports.some((r) => !calendarOf(rows).isWorkingDay(r.reportDate))) throw new Error("seed has a report on a day off");
  const insert = <T extends Parameters<typeof db.insert>[0]>(table: T, values: T["$inferInsert"][]) =>
    Array.from({ length: Math.ceil(values.length / 200) }, (_, i) => db.insert(table).values(values.slice(i * 200, i * 200 + 200)));
  const [first, ...rest] = [
    ...clear(db),
    db.delete(s.settings).where(eq(s.settings.key, "ai_mode")),
    ...keepAccounts(db, rows.personas.map((p) => p.id), actorId),
    ...insert(s.buyers, rows.buyers),
    ...insert(s.suppliers, rows.suppliers),
    ...insert(s.factories, rows.factories),
    ...insert(s.lines, rows.lines),
    ...insert(s.holidays, rows.holidays),
    ...insert(s.personas, rows.personas),
    ...insert(s.orders, rows.orders),
    ...insert(s.orderStages, rows.orderStages),
    ...insert(s.orderColours, rows.orderColours),
    ...insert(s.figures, rows.figures),
    ...insert(s.approvals, rows.approvals),
    ...insert(s.productionReports, rows.productionReports),
    ...insert(s.materialRequirements, rows.materialRequirements),
    ...insert(s.materialEvents, rows.materialEvents),
    ...insert(s.shipments, rows.shipments),
    ...insert(s.departures, rows.departures),
    ...insert(s.actions, rows.actions),
    ...insert(s.events, rows.events),
    ...insert(s.settings, rows.settings),
    newEpoch(db),
  ];
  /* One batch is one transaction and one round trip to a remote database. */
  await db.batch([first, ...rest]);
  /* Saved model answers, so the demo does not depend on the network or a quota. */
  if (AI_CACHE.length) await db.insert(s.aiCalls).values(AI_CACHE).onConflictDoNothing();
}
