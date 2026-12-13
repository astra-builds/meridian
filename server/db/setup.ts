/* Opens the database, applies migrations and seeds it when it is empty or was
   seeded by an earlier version. */
import { mkdirSync } from "node:fs";
import { eq } from "drizzle-orm";
import { migrateDb, openDb, remoteUrl } from "./client.js";
import { settings } from "./schema.js";
import { seedDb } from "./seed.js";

export async function setupDb({ reset = false, force = false } = {}) {
  if (!remoteUrl()) mkdirSync("data", { recursive: true });
  const db = openDb();
  await migrateDb(db);
  if (reset && !force && (await db.query.settings.findFirst({ where: eq(settings.key, "data") }))?.value === "own")
    throw new Error("This database holds a company's own records. The tables are up to date and nothing was deleted. To delete everything, add -- --delete-own-records");
  if (reset || !(await db.query.settings.findFirst({ where: eq(settings.key, "epoch") }))) await seedDb(db);
  return db;
}
