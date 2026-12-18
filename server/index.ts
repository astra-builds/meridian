/* The API. Route handlers stay thin: scope in modules/scope.ts, write rules in
   modules/commands.ts, calculations in domain/, sign-in in auth/. */
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { AiBody, ReadNoteBody, ReadSlipBody, AiModeBody, Command, ConfirmBody } from "../shared/commands.js";
import { draftOpening, explainOptions, type Ai, readNote, readSlip } from "./ai/tasks.js";
import { llmFromEnv, type Llm } from "./ai/llm.js";
import type { Db } from "./db/client.js";
import * as s from "./db/schema.js";
import { addAuth, type AuthOptions, type Env } from "./auth/routes.js";
import { emptyDb, seedDb } from "./db/seed.js";
import { analyticsOf } from "./domain/analytics.js";
import { loadOf } from "./domain/capacity.js";
import { decisionOf, inputsChanged, type DecisionEffect } from "./domain/decision.js";
import { assess, materialsOf } from "./domain/health.js";
import { buildOptions } from "./domain/options.js";
import { can, may, type Persona } from "./domain/permissions.js";
import { execute } from "./modules/commands.js";
import { listOrders, orderDetail } from "./modules/orders.js";
import { restoreBackup, takeBackup } from "./modules/backup.js";
import { loadRows, readSettings as read, saveChange, type Reach } from "./modules/repo.js";
import { scopeRows } from "./modules/scope.js";
import { previewVoiceCommand, voiceSummary } from "./modules/voice.js";

/** The least a command has to read to be judged. */
function reachOf(command: Command): Reach {
  if ("requirementId" in command) return { requirementId: command.requirementId };
  if ("po" in command) return { po: command.po };
  return command.type === "remove" ? "all" : "lists";
}

export function createApp(db: Db, { llm = llmFromEnv(), now = Date.now, openSetup = false, identify }: { llm?: Llm | null } & Partial<AuthOptions> = {}) {
  const app = new Hono<Env>().basePath("/api");
  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  const readSettings = () => read(db, now());
  const today = async () => (await readSettings()).today;
  /* Only a restored backup and a slip photo are large; Vercel itself stops at 4.5 MB. */
  const tooBig = (c: { json: (body: { error: string }, status: 413) => Response }) => c.json({ error: "That request is too large." }, 413);
  const small = bodyLimit({ maxSize: 16 * 1024, onError: tooBig });
  const large = bodyLimit({ maxSize: 4 * 1024 * 1024, onError: tooBig });
  app.use("*", (c, next) => (c.req.path === "/api/restore" || c.req.path === "/api/ai/read-slip" ? large : small)(c, next));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Something went wrong on the server. Nothing was saved." }, 500);
  });

  const body = async <T extends z.ZodType>(request: Request, schema: T) => schema.safeParse(await request.json().catch(() => null));

  app.get("/health", (c) => c.json({ ok: true }));
  addAuth(app, db, { now, openSetup, identify });

  /* Replacing records, backups and the AI switch belong to the manager who is
     signed in, whoever they are looking through. Voice sessions stay read-only. */
  for (const path of ["/demo/*", "/backup", "/restore"]) {
    app.use(path, async (c, next) => {
      if (c.var.voice) return c.json({ error: "Voice sessions are read-only for administration." }, 403);
      return c.var.account.role === "manager" ? next() : c.json({ error: "Only the manager can do this." }, 403);
    });
  }
  app.post("/demo/reset", async (c) => {
    if ((await readSettings()).own && !(await body(c.req.raw, ConfirmBody)).success) return c.json({ error: "This would delete your own records. Confirm it in Setup." }, 409);
    await seedDb(db, c.var.account.id);
    return c.json({ ok: true });
  });
  app.post("/demo/empty", async (c) => {
    if (!(await body(c.req.raw, ConfirmBody)).success) return c.json({ error: "Confirm that every record may be deleted." }, 400);
    await emptyDb(db, now(), c.var.account);
    return c.json({ ok: true });
  });
  app.post("/demo/ai-mode", async (c) => {
    const parsed = await body(c.req.raw, AiModeBody);
    if (!parsed.success) return c.json({ error: "Unknown AI mode." }, 400);
    await db.insert(s.settings).values({ key: "ai_mode", value: parsed.data.mode }).onConflictDoUpdate({ target: s.settings.key, set: { value: parsed.data.mode } });
    return c.json({ ok: true });
  });

  app.get("/backup", async (c) => {
    const name = `meridian-${(await readSettings()).at.slice(0, 16).replace(":", "")}.json.gz`;
    return c.body(new Uint8Array(await takeBackup(db, now())), 200, { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${name}"` });
  });
  app.post("/restore", async (c) => {
    if (c.req.header("x-confirm") !== "replace all records") return c.json({ error: "Confirm that every record may be replaced." }, 400);
    const problem = await restoreBackup(db, new Uint8Array(await c.req.arrayBuffer()), c.var.account.id);
    return problem ? c.json({ error: problem }, 400) : c.json({ ok: true });
  });

  /* Everything this persona may see. Windows poll this, so it answers cheaply when nothing moved. */
  app.get("/state", async (c) => {
    const settings = await readSettings();
    const ai = { mode: settings.aiMode, configured: !!llm, slips: !!llm?.see };
    const also = c.req.query("order");
    const version = `${settings.epoch}:${settings.minutes}:${settings.today}:${settings.aiMode}:${c.var.persona.id}:${also ?? ""}`;
    if (c.req.query("since") === version) return c.json({ unchanged: true });
    const rows = await loadRows(db, { today: settings.today, also });
    return c.json({ version, today: settings.today, minutes: settings.minutes, own: settings.own, ai, me: c.var.persona.id, older: rows.older, rows: scopeRows(rows, c.var.persona) });
  });

  app.post("/commands", async (c) => {
    if (c.var.voice) return c.json({ error: "Save this change by clicking Confirm on screen." }, 403);
    const parsed = await body(c.req.raw, Command);
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "That request is not valid." }, 400);
    /* The clock is read first: if anyone saves while we check, our save is refused. */
    const settings = await readSettings();
    const outcome = execute(await loadRows(db, reachOf(parsed.data)), c.var.persona, parsed.data, { today: settings.today, at: settings.at, newId: () => crypto.randomUUID(), accountId: c.var.account.id });
    if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
    if (!(await saveChange(db, settings, outcome.change))) return c.json({ error: "Someone else saved first. Check the figures and try again." }, 409);
    return c.json({ ok: true });
  });

  /* How full a factory is, as daily totals: the answer needs every order, and names none. */
  app.get("/load", async (c) => {
    if (!may(c.var.persona, "edit_orders")) return c.json({ error: "Your role cannot do this." }, 403);
    const day = await today();
    const rows = await loadRows(db, { today: day });
    const factoryId = c.req.query("factory") ?? "";
    if (!rows.factories.some((f) => f.id === factoryId)) return c.json({ error: "Factory not found." }, 404);
    return c.json(loadOf(rows, factoryId, day));
  });

  /* Six months of records, read when the screen is opened: too much to poll. */
  app.get("/analytics", async (c) => {
    const { persona } = c.var;
    const rows = await loadRows(db);
    const factoryId = persona.factoryId ?? c.req.query("factory") ?? "";
    if (!rows.factories.some((f) => f.id === factoryId)) return c.json({ error: "Factory not found." }, 404);
    return c.json(analyticsOf(rows, scopeRows(rows, persona), persona.role, factoryId, await today()));
  });

  app.get("/orders", async (c) => c.json(listOrders(await loadRows(db, { today: await today() }), c.var.persona, await today())));
  app.get("/orders/:po", async (c) => {
    const detail = orderDetail(await loadRows(db, { po: c.req.param("po") }), c.var.persona, c.req.param("po"), await today());
    return detail ? c.json(detail) : c.json({ error: "Order not found." }, 404);
  });

  /* The order, its options and the model settings, for the two AI routes. */
  const forAi = async (persona: Persona, request: Request) => {
    const parsed = await body(request, AiBody);
    const rows = await loadRows(db, parsed.success ? { po: parsed.data.po } : "lists");
    const order = parsed.success ? scopeRows(rows, persona).orders.find((o) => o.poNumber === parsed.data.po) : undefined;
    if (!order) return null;
    const settings = await readSettings();
    const ai: Ai = { db, llm, mode: settings.aiMode };
    return { rows, order, ai, today: settings.today };
  };

  app.post("/ai/explain", async (c) => {
    const found = await forAi(c.var.persona, c.req.raw);
    if (!found) return c.json({ error: "Order not found." }, 404);
    const { rows, order, ai, today } = found;
    if (!can(c.var.persona, "see_money", order)) return c.json({ error: "Your role cannot do this on this order." }, 403);
    const { options } = buildOptions(rows, order, assess(rows, order, today), today);
    return c.json(await explainOptions(ai, rows, order, options));
  });

  app.post("/ai/read-note", async (c) => {
    const parsed = await body(c.req.raw, ReadNoteBody);
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "That request is not valid." }, 400);
    const { requirementId, note } = parsed.data;
    const rows = await loadRows(db, { requirementId });
    const orderId = rows.materialRequirements.find((r) => r.id === requirementId)?.orderId;
    const order = scopeRows(rows, c.var.persona).orders.find((o) => o.id === orderId);
    if (!order) return c.json({ error: "Order not found." }, 404);
    if (!can(c.var.persona, "promise", order)) return c.json({ error: "Your role cannot do this on this order." }, 403);
    const material = materialsOf(rows, order).find((m) => m.id === requirementId)!;
    const settings = await readSettings();
    return c.json(await readNote({ db, llm, mode: settings.aiMode }, { note, today: settings.today, unit: material.unit, outstanding: material.outstanding }));
  });

  app.post("/ai/read-slip", async (c) => {
    const parsed = await body(c.req.raw, ReadSlipBody);
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "That request is not valid." }, 400);
    const { requirementId, image } = parsed.data;
    const rows = await loadRows(db, { requirementId });
    const orderId = rows.materialRequirements.find((r) => r.id === requirementId)?.orderId;
    const order = scopeRows(rows, c.var.persona).orders.find((o) => o.id === orderId);
    if (!order) return c.json({ error: "Order not found." }, 404);
    if (!can(c.var.persona, "arrival", order)) return c.json({ error: "Your role cannot do this on this order." }, 403);
    const material = materialsOf(rows, order).find((m) => m.id === requirementId)!;
    const settings = await readSettings();
    const item = [material.item, material.colour].filter(Boolean).join(", ");
    const read = await readSlip({ db, llm, mode: settings.aiMode }, { item, unit: material.unit, outstanding: material.outstanding }, image);
    return read ? c.json(read) : c.json({ error: "The photo could not be read. Type the quantity." }, 503);
  });

  app.post("/ai/draft", async (c) => {
    const found = await forAi(c.var.persona, c.req.raw);
    if (!found) return c.json({ error: "Order not found." }, 404);
    const { rows, order, ai, today } = found;
    if (!can(c.var.persona, "approve_email", order)) return c.json({ error: "Your role cannot do this on this order." }, 403);
    const decision = decisionOf(rows, order.id);
    if (decision?.status !== "approved" || inputsChanged(rows, order, decision, today)) return c.json({ error: "There is no standing decision to write about." }, 409);
    const { title } = (decision.effect as DecisionEffect).inputs;
    const buyer = rows.buyers.find((b) => b.id === order.buyerId)!.name;
    return c.json(await draftOpening(ai, { buyer, style: order.style, kind: decision.body === "to_propose" ? "request" : "notice", plan: title }));
  });

  app.get("/voice/summary", async (c) => {
    const settings = await readSettings();
    const rows = await loadRows(db, { today: settings.today });
    return c.json(voiceSummary(rows, c.var.persona, settings.today, settings.own, settings.aiMode));
  });

  app.post("/voice/preview", async (c) => {
    const parsed = await body(c.req.raw, Command);
    if (!parsed.success) return c.json({ ok: false, status: 400, error: parsed.error.issues[0]?.message ?? "That request is not valid." }, 400);
    const settings = await readSettings();
    const preview = previewVoiceCommand(await loadRows(db, reachOf(parsed.data)), c.var.persona, parsed.data, {
      today: settings.today,
      at: settings.at,
      newId: () => "preview",
      accountId: c.var.account.id,
    });
    return preview.ok ? c.json(preview) : c.json(preview, preview.status as 400 | 403 | 404 | 409);
  });

  return app;
}
