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
    if (/^(LLM_|AI_MODE$|AI_DAILY_LIMIT$|VOICE_|WHISPER_|TTS_|PIPER_|GEMINI_|GOOGLE_API_KEY$|MERIDIAN_API_URL$)/.test(key) && value) process.env[key] ??= value;
  }
}

const root = new Hono();
root.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});
const voiceOrigin = `http://127.0.0.1:${process.env.VOICE_PORT ?? 7860}`;
root.get("/voice/health", async (c) => {
  try {
    const res = await fetch(`${voiceOrigin}/voice/health`, { signal: AbortSignal.timeout(2000) });
    return new Response(res.body, { status: res.status, headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" } });
  } catch {
    return c.json({ ok: false, error: "Voice service is not running." }, 503);
  }
});
root.post("/voice/connect", async (c) => {
  try {
    const res = await fetch(`${voiceOrigin}/voice/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await c.req.arrayBuffer(),
      signal: AbortSignal.timeout(5000),
    });
    return new Response(res.body, { status: res.status, headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" } });
  } catch {
    return c.json({ error: "Voice service is not running." }, 503);
  }
});
root.route("/", createApp(await setupDb(), { openSetup: isLocal() }));
if (process.env.NODE_ENV === "production") {
  root.use("*", serveStatic({ root: "./dist" }));
  root.get("*", serveStatic({ path: "./dist/index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: root.fetch, port }, () => console.log(`Meridian API on http://localhost:${port}`));
