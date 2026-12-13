import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema.js";

/** Set on Vercel by the Turso integration; unset locally, so the file is used. */
export const remoteUrl = () => process.env.DATABASE_URL ?? process.env.TURSO_DATABASE_URL;

/** A file on this machine, not a deployment's database. */
export const isLocal = () => (remoteUrl() ?? "file:").startsWith("file:");

export function openDb(url = remoteUrl() ?? "file:data/meridian.db") {
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN ?? process.env.TURSO_AUTH_TOKEN });
  return drizzle({ client, schema });
}

export type Db = ReturnType<typeof openDb>;

export const migrateDb = (db: Db) => migrate(db, { migrationsFolder: "server/db/migrations" });
