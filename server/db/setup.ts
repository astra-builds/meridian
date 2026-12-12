/* Opens the database, applies migrations and seeds it when it is empty. */
import { mkdirSync } from "node:fs";
import { migrateDb, openDb, remoteUrl } from "./client.js";
import { seedDb } from "./seed.js";

export async function setupDb({ reset = false } = {}) {
  if (!remoteUrl()) mkdirSync("data", { recursive: true });
  const db = openDb();
  await migrateDb(db);
  if (reset || !(await db.query.personas.findFirst())) await seedDb(db);
  return db;
}
