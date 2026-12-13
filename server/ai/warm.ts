/* npm run ai:warm: asks the configured model for the demo's texts and saves the
   answers that passed the checks. Run it again when a prompt or the story
   changes. Uses a throwaway database. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { eq } from "drizzle-orm";
import { migrateDb, openDb } from "../db/client.js";
import { aiCalls } from "../db/schema.js";
import { seedDb } from "../db/seed.js";
import { createApp } from "../index.js";
import { llmFromEnv } from "./llm.js";
import { byHeader, playStory } from "./story.js";

const llm = llmFromEnv({ ...parseEnv(readFileSync(".env.local", "utf8")), ...process.env } as NodeJS.ProcessEnv);
if (!llm) throw new Error("Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL in .env.local first.");

const dir = mkdtempSync(join(tmpdir(), "meridian-warm-"));
try {
  const db = openDb(`file:${join(dir, "warm.db")}`);
  await migrateDb(db);
  await seedDb(db);
  await db.delete(aiCalls);
  const sources = await playStory(createApp(db, { llm, identify: byHeader }));
  if (sources.includes("fallback")) throw new Error(`Some answers fell back to the template (${sources.join(", ")}). Nothing was saved; try again.`);
  const rows = await db.select().from(aiCalls).where(eq(aiCalls.status, "ok"));
  writeFileSync("server/db/ai-cache.ts", `/* Real model answers for the demo's steps, written by \`npm run ai:warm\`. */\nexport const AI_CACHE: (typeof import(\"./schema.js\").aiCalls.$inferInsert)[] = ${JSON.stringify(rows, null, 2)};\n`);
  console.log(`Saved ${rows.length} answers from ${llm.model}.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
