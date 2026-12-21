/* Who is asking. Everything after this in the API has a signed-in person. */
import { eq } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { BlankSchema } from "hono/types";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { accounts, personas } from "../db/schema.js";
import type { Persona } from "../domain/permissions.js";
import { readSettings } from "../modules/repo.js";
import { SESSION_DAYS, changePassword, endSession, giveAccess, hasAccounts, hashPassword, sessionByHash, sessionDigest, sessionOf, signIn, startSession, takeAccess, type SignedIn } from "./accounts.js";
import { VOICE_TOKEN_TTL_MS, mintVoiceToken, verifyVoiceToken, voiceTokenSecret } from "./voiceToken.js";

/** persona is who the request acts as; account is who is really signed in. */
export type Env = { Variables: { persona: Persona; account: Persona; signedIn: SignedIn | null; voice: boolean } };
export type AuthOptions = {
  now: () => number;
  /** Local runs may create the first account in the browser. A deployment may not. */
  openSetup: boolean;
  /** Tests only: names the person directly, in place of a session. */
  identify?: (request: Request) => string | null;
};

const COOKIE = "meridian_session";
const Username = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, "A username is 3 to 30 letters, digits, dots or dashes.");
const Password = z.string().min(10, "A password needs at least 10 characters.").max(200);
const said = (result: { error: z.ZodError }) => result.error.issues[0]?.message ?? "That request is not valid.";

export function addAuth(app: Hono<Env, BlankSchema, "/api">, db: Db, { now, openSetup, identify }: AuthOptions) {
  const read = async (c: Context<Env>) => c.req.json().catch(() => null);
  const clientIp = (c: Context<Env>) => (c.req.header("x-real-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0] ?? "local").trim();
  const keep = (c: Context<Env>, token: string) =>
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Strict", path: "/", maxAge: SESSION_DAYS * 86_400, secure: (c.req.header("x-forwarded-proto") ?? new URL(c.req.url).protocol).startsWith("https") });

  /* Another site cannot set this header without asking first, and is never answered. */
  app.use("*", async (c, next) => {
    if (!identify && c.req.method !== "GET" && c.req.header("x-meridian") !== "1") return c.json({ error: "That request is not valid." }, 403);
    await next();
  });

  app.get("/session", async (c) => {
    const me = await sessionOf(db, getCookie(c, COOKIE), now());
    if (!me) return c.json({ signedIn: false, firstRun: openSetup && !(await hasAccounts(db)) });
    const { own } = await readSettings(db, now());
    return c.json({ signedIn: true, persona: me.persona, username: me.username, mustChange: me.mustChange, viewAs: !own && me.persona.role === "manager" });
  });

  app.post("/sign-in", async (c) => {
    const body = z.object({ username: z.string().max(60), password: z.string().max(200) }).safeParse(await read(c));
    if (!body.success) return c.json({ error: "Enter a username and password." }, 400);
    const result = await signIn(db, { ...body.data, ip: clientIp(c) }, now());
    if (!result.ok) return c.json({ error: result.error }, result.status);
    keep(c, result.token);
    return c.json({ ok: true });
  });

  app.post("/first-account", async (c) => {
    if (!openSetup || (await hasAccounts(db))) return c.json({ error: "The first account already exists." }, 403);
    const body = z.object({ username: Username, password: Password }).safeParse(await read(c));
    if (!body.success) return c.json({ error: said(body) }, 400);
    const manager = await db.query.personas.findFirst({ where: eq(personas.role, "manager") });
    if (!manager) return c.json({ error: "There is no manager in the records." }, 409);
    const added = await db.insert(accounts).values({ personaId: manager.id, username: body.data.username, passwordHash: await hashPassword(body.data.password), mustChange: false }).onConflictDoNothing().returning();
    if (!added.length) return c.json({ error: "The first account already exists." }, 403);
    keep(c, await startSession(db, manager.id, now()));
    return c.json({ ok: true });
  });

  app.use("*", async (c, next) => {
    c.set("voice", false);
    if (identify) {
      const persona = await db.query.personas.findFirst({ where: eq(personas.id, identify(c.req.raw) ?? "") });
      if (!persona) return c.json({ error: "Sign in first." }, 401);
      c.set("persona", persona);
      c.set("account", persona);
      c.set("signedIn", null);
      return next();
    }
    const cookie = getCookie(c, COOKIE);
    const authz = !cookie ? c.req.header("authorization") : undefined;
    if (authz?.startsWith("Bearer ")) {
      const secret = voiceTokenSecret();
      const claims = secret ? verifyVoiceToken(authz.slice(7).trim(), secret, now()) : null;
      if (!claims) return c.json({ error: "Voice session expired. Connect again." }, 401);
      const me = await sessionByHash(db, claims.sid, now());
      if (!me || me.persona.id !== claims.accountId) return c.json({ error: "Sign in first." }, 401);
      if (me.mustChange) return c.json({ error: "Choose your own password first." }, 403);
      c.set("signedIn", me);
      c.set("account", me.persona);
      c.set("persona", me.persona);
      c.set("voice", true);
      if (claims.personaId !== me.persona.id && me.persona.role === "manager" && !(await readSettings(db, now())).own) {
        const persona = await db.query.personas.findFirst({ where: eq(personas.id, claims.personaId) });
        if (persona) c.set("persona", persona);
      }
      return next();
    }
    const me = await sessionOf(db, cookie, now());
    if (!me) return c.json({ error: "Sign in first." }, 401);
    if (me.mustChange && !["/api/password", "/api/sign-out"].includes(c.req.path)) return c.json({ error: "Choose your own password first." }, 403);
    c.set("signedIn", me);
    c.set("account", me.persona);
    c.set("persona", me.persona);
    /* On the sample only, a manager may look through someone else's eyes. */
    const other = c.req.header("x-persona");
    if (other && other !== me.persona.id && me.persona.role === "manager" && !(await readSettings(db, now())).own) {
      const persona = await db.query.personas.findFirst({ where: eq(personas.id, other) });
      if (persona) c.set("persona", persona);
    }
    await next();
  });

  app.post("/voice/token", async (c) => {
    if (c.var.voice) return c.json({ error: "Voice sessions cannot mint another voice token." }, 403);
    const settings = await readSettings(db, now());
    if (settings.aiMode === "off") return c.json({ error: "Voice is unavailable while AI mode is off." }, 409);
    const secret = voiceTokenSecret();
    if (!secret) return c.json({ error: "Voice token secret is not configured." }, 503);
    const cookie = getCookie(c, COOKIE);
    if (!cookie) return c.json({ error: "Sign in first." }, 401);
    const expiresAt = now() + VOICE_TOKEN_TTL_MS;
    const token = mintVoiceToken({ sid: sessionDigest(cookie), accountId: c.var.account.id, personaId: c.var.persona.id, exp: expiresAt }, secret);
    return c.json({ token, expiresAt, persona: c.var.persona, aiMode: settings.aiMode });
  });

  app.post("/sign-out", async (c) => {
    if (c.var.voice) return c.json({ error: "Voice sessions are read-only for administration." }, 403);
    await endSession(db, getCookie(c, COOKIE) ?? "");
    deleteCookie(c, COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.post("/password", async (c) => {
    if (c.var.voice) return c.json({ error: "Voice sessions are read-only for administration." }, 403);
    const body = z.object({ current: z.string().max(200), next: Password }).safeParse(await read(c));
    if (!body.success) return c.json({ error: said(body) }, 400);
    const problem = await changePassword(db, c.var.signedIn!, getCookie(c, COOKIE)!, body.data.current, body.data.next, { ip: clientIp(c), now: now() });
    return problem ? c.json({ error: problem.error }, problem.status) : c.json({ ok: true });
  });

  /* The manager looks after everyone's access. Voice sessions stay read-only. */
  app.use("/accounts", async (c, next) => (c.var.voice ? c.json({ error: "Voice sessions are read-only for administration." }, 403) : next()));
  app.use("/accounts", async (c, next) => (c.var.account.role === "manager" ? next() : c.json({ error: "Only the manager looks after accounts." }, 403)));
  app.get("/accounts", async (c) => c.json(await db.select({ personaId: accounts.personaId, username: accounts.username, mustChange: accounts.mustChange, disabled: accounts.disabled }).from(accounts)));
  app.post("/accounts", async (c) => {
    const body = z.discriminatedUnion("do", [z.object({ do: z.literal("give"), personaId: z.string(), username: Username }), z.object({ do: z.literal("take"), personaId: z.string() })]).safeParse(await read(c));
    if (!body.success) return c.json({ error: said(body) }, 400);
    const { personaId } = body.data;
    if (personaId === c.var.account.id) return c.json({ error: "Change your own password from your name in the menu." }, 400);
    if (!(await db.query.personas.findFirst({ where: eq(personas.id, personaId) }))) return c.json({ error: "That person no longer exists." }, 404);
    if (body.data.do === "take") {
      await takeAccess(db, personaId);
      return c.json({ ok: true });
    }
    const taken = await db.query.accounts.findFirst({ where: eq(accounts.username, body.data.username) });
    if (taken && taken.personaId !== personaId) return c.json({ error: "That username is taken." }, 409);
    return c.json({ password: await giveAccess(db, personaId, body.data.username) });
  });
}
