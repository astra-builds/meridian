/* Local entry: the API, plus the built site in production mode. */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { setupDb } from "./db/setup.js";
import { createApp } from "./index.js";

const root = new Hono().route("/", createApp(await setupDb()));
if (process.env.NODE_ENV === "production") {
  root.use("*", serveStatic({ root: "./dist" }));
  root.get("*", serveStatic({ path: "./dist/index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: root.fetch, port }, () => console.log(`Meridian API on http://localhost:${port}`));
