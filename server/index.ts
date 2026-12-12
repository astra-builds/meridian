/* The API. Route handlers stay thin; rules live in server/domain. Identity is a
   demo persona in a cookie: scope is enforced here, but this is not real auth. */
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Db } from "./db/client.js";
import * as s from "./db/schema.js";
import { seedDb } from "./db/seed.js";
import type { Persona } from "./domain/permissions.js";
import { listOrders, orderDetail, summary } from "./modules/orders.js";

export function createApp(db: Db) {
  const app = new Hono<{ Variables: { persona: Persona } }>().basePath("/api");
  const findPersona = (id: string) => db.query.personas.findFirst({ where: eq(s.personas.id, id) });

  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/personas", async (c) => c.json((await db.select().from(s.personas)).map(({ id, name, role }) => ({ id, name, role }))));
  app.post("/session", async (c) => {
    const body = z.object({ personaId: z.string() }).safeParse(await c.req.json().catch(() => null));
    const persona = body.success ? await findPersona(body.data.personaId) : undefined;
    if (!persona) return c.json({ error: "Unknown persona" }, 400);
    setCookie(c, "persona", persona.id, { path: "/", sameSite: "Lax", httpOnly: true });
    return c.json({ id: persona.id, name: persona.name, role: persona.role });
  });
  app.post("/demo/reset", async (c) => {
    await seedDb(db);
    return c.json({ ok: true });
  });

  app.use("*", async (c, next) => {
    const persona = await findPersona(getCookie(c, "persona") ?? "");
    if (!persona) return c.json({ error: "Choose a persona first" }, 401);
    c.set("persona", persona);
    await next();
  });
  app.get("/me", (c) => {
    const { id, name, role } = c.var.persona;
    return c.json({ id, name, role });
  });
  app.get("/summary", async (c) => c.json(await summary(db, c.var.persona)));
  app.get("/orders", async (c) => c.json(await listOrders(db, c.var.persona)));
  app.get("/orders/:po", async (c) => {
    const detail = await orderDetail(db, c.var.persona, c.req.param("po"));
    return detail ? c.json(detail) : c.json({ error: "Order not found" }, 404);
  });

  return app;
}
