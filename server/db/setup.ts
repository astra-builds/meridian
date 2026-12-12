/* Opens the database, applies migrations and seeds it when it is empty. */
import { mkdirSync } from "node:fs";
import { migrateDb, openDb } from "./client";
import { seedDb } from "./seed";

export async function setupDb({ reset = false } = {}) {
  if (!process.env.DATABASE_URL) mkdirSync("data", { recursive: true });
  const db = openDb();
  await migrateDb(db);
  if (reset || !(await db.query.personas.findFirst())) await seedDb(db);
  return db;
}
