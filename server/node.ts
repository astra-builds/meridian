/* Local entry: the API, plus the built site in production mode. */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import api from "./index";

const root = new Hono().route("/", api);
if (process.env.NODE_ENV === "production") {
  root.use("*", serveStatic({ root: "./dist" }));
  root.get("*", serveStatic({ path: "./dist/index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: root.fetch, port }, () => console.log(`Meridian API on http://localhost:${port}`));
