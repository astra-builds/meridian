/* Local entry: the API, plus the built site in production mode. */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { isLocal } from "./db/client.js";
import { setupDb } from "./db/setup.js";
import { createApp } from "./index.js";

/* Only the model settings are read from .env.local: a pulled Vercel
   file also holds the remote database, which local runs must not touch. */
if (existsSync(".env.local")) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(".env.local", "utf8")))) {
    if (/^(LLM_|AI_MODE$|AI_DAILY_LIMIT$)/.test(key) && value) process.env[key] ??= value;
  }
}

const root = new Hono();
root.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});
root.route("/", createApp(await setupDb(), { openSetup: isLocal() }));
if (process.env.NODE_ENV === "production") {
  root.use("*", serveStatic({ root: "./dist" }));
  root.get("*", serveStatic({ path: "./dist/index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: root.fetch, port }, () => console.log(`Meridian API on http://localhost:${port}`));
