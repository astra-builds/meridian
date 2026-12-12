import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";

export function openDb(url = process.env.DATABASE_URL ?? "file:data/meridian.db") {
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  return drizzle({ client, schema });
}

export type Db = ReturnType<typeof openDb>;

export const migrateDb = (db: Db) => migrate(db, { migrationsFolder: "server/db/migrations" });
