/* Sign-in with real sessions: what a stranger, a colleague and a manager can do. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { giveAccess } from "./auth/accounts.js";
import { Db, migrateDb, openDb } from "./db/client.js";
import { accounts, sessions, signInAttempts } from "./db/schema.js";
import { seedDb } from "./db/seed.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-auth-"));
const START = Date.parse("2026-12-21T04:00:00Z");
const PASSWORD = "a long enough phrase";
const CONFIRM = { confirm: "delete my data" };
let now = START;
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  app = createApp(db, { llm: null, now: () => now, openSetup: true });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(async () => {
  now = START;
  await seedDb(db);
  for (const t of [accounts, sessions, signInAttempts]) await db.delete(t);
});

/** A browser: it keeps its cookie and sends the header only our own pages can. */
function browser(ip = "10.0.0.1") {
  let cookie = "";
  const send = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await app.request(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-meridian": "1", "x-real-ip": ip, cookie, ...headers },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return response;
  };
  return { send, json: async (path: string, body?: unknown, headers?: Record<string, string>) => (await send(path, body, headers)).json(), raw: () => cookie };
}
const first = async () => {
  const b = browser();
  expect((await b.send("/first-account", { username: "Farid", password: PASSWORD })).status).toBe(200);
  return b;
};
/** A colleague who has chosen their own password. */
const join_ = async (personaId: string, username: string, ip = "10.0.0.2") => {
  const temporary = await giveAccess(db, personaId, username);
  const b = browser(ip);
  expect((await b.send("/sign-in", { username, password: temporary })).status).toBe(200);
  expect((await b.send("/password", { current: temporary, next: PASSWORD })).status).toBe(200);
  return b;
};

test("a stranger can see and change nothing", async () => {
  const b = browser();
  for (const path of ["/state", "/orders", "/orders/PO-2048", "/accounts", "/backup"]) expect([path, (await b.send(path)).status]).toEqual([path, 401]);
  for (const path of ["/commands", "/demo/reset", "/demo/empty", "/demo/ai-mode", "/ai/explain", "/ai/draft", "/restore", "/accounts", "/password"]) expect([path, (await b.send(path, {})).status]).toEqual([path, 401]);
  /* Naming a person is not enough. */
  expect((await b.send("/state", undefined, { "x-persona": "manager" })).status).toBe(401);
  expect(await b.json("/session")).toEqual({ signedIn: false, firstRun: true });
});

test("the first account is made once, and never on a deployment", async () => {
  await first();
  expect((await browser().send("/first-account", { username: "mallory", password: PASSWORD })).status).toBe(403);
  for (const t of [accounts, sessions]) await db.delete(t);
  const deployed = createApp(db, { llm: null, now: () => now });
  expect((await deployed.request("/api/first-account", { method: "POST", headers: { "x-meridian": "1" }, body: JSON.stringify({ username: "mallory", password: PASSWORD }) })).status).toBe(403);
});

test("the cookie cannot be read by scripts or sent from other sites, and is secure over https", async () => {
  const response = await app.request("/api/first-account", { method: "POST", headers: { "x-meridian": "1", "x-forwarded-proto": "https" }, body: JSON.stringify({ username: "farid", password: PASSWORD }) });
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Strict/);
  expect(cookie).toMatch(/Secure/);
  /* A form on another site cannot set our header. */
  expect((await app.request("/api/demo/reset", { method: "POST", headers: { cookie: cookie.split(";")[0] } })).status).toBe(403);
  const [stored] = await db.select().from(sessions);
  expect(cookie).not.toContain(stored.tokenHash);
});

describe("signing in", () => {
  test("a temporary password opens nothing until it is replaced", async () => {
    const temporary = await giveAccess(db, "nadia", "nadia");
    const b = browser();
    await b.send("/sign-in", { username: " NADIA ", password: temporary });
    expect((await b.send("/state")).status).toBe(403);
    expect((await b.send("/password", { current: temporary, next: "short" })).status).toBe(400);
    expect((await b.send("/password", { current: temporary, next: temporary })).status).toBe(400);
    expect((await b.send("/password", { current: temporary, next: PASSWORD })).status).toBe(200);
    expect((await b.send("/state")).status).toBe(200);
  });

  test("guessing is stopped, for that person and address only, and the window passes", async () => {
    await join_("nadia", "nadia");
    const thief = browser("6.6.6.6");
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push((await thief.send("/sign-in", { username: "nadia", password: `guess ${i}` })).status);
    expect(tries).toEqual([401, 401, 401, 401, 401, 429]);
    /* Even the right password waits, or the limit would confirm it. */
    expect((await thief.send("/sign-in", { username: "nadia", password: PASSWORD })).status).toBe(429);
    expect((await browser("10.0.0.2").send("/sign-in", { username: "nadia", password: PASSWORD })).status).toBe(200);
    now += 16 * 60_000;
    expect((await thief.send("/sign-in", { username: "nadia", password: PASSWORD })).status).toBe(200);
  });

  test("guesses sent all at once are stopped too", async () => {
    await join_("nadia", "nadia");
    const thief = browser("6.6.6.6");
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => thief.send("/sign-in", { username: "nadia", password: `guess ${i}` })));
    expect(burst.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);
    /* The refused ones are not counted, so they do not lengthen the wait. */
    expect(await db.$count(signInAttempts)).toBeLessThanOrEqual(6);
  });

  test("guesses at the current password are limited, even all at once", async () => {
    const nadia = await join_("nadia", "nadia");
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => nadia.send("/password", { current: `guess ${i}`, next: "another long phrase" })));
    expect(burst.filter((r) => r.status === 400).length).toBeLessThanOrEqual(5);
  });

  test("an unknown name and a wrong password get the same answer", async () => {
    await join_("nadia", "nadia");
    const wrong = await browser().json("/sign-in", { username: "nadia", password: "wrong" });
    expect(await browser().json("/sign-in", { username: "nobody", password: "wrong" })).toEqual(wrong);
  });

  test("a session ends after a week, on signing out, and everywhere else when the password changes", async () => {
    const here = await join_("nadia", "nadia");
    const there = browser("10.0.0.3");
    await there.send("/sign-in", { username: "nadia", password: PASSWORD });
    expect((await here.send("/password", { current: PASSWORD, next: "another long phrase" })).status).toBe(200);
    expect([(await here.send("/state")).status, (await there.send("/state")).status]).toEqual([200, 401]);
    const old = here.raw();
    await here.send("/sign-out", {});
    expect((await app.request("/api/state", { headers: { cookie: old } })).status).toBe(401);
    await there.send("/sign-in", { username: "nadia", password: "another long phrase" });
    now += 8 * 86_400_000;
    expect((await there.send("/state")).status).toBe(401);
  });
});

describe("who you are", () => {
  test("only a manager looks through other eyes, and only on the sample", async () => {
    const boss = await first();
    const me = async (b: ReturnType<typeof browser>, as: string) => ((await b.json("/state", undefined, { "x-persona": as })) as { me: string }).me;
    expect(await me(boss, "jahid")).toBe("jahid");
    const nadia = await join_("nadia", "nadia");
    expect(await me(nadia, "manager")).toBe("nadia");
    expect((await nadia.send("/demo/reset", {}, { "x-persona": "manager" })).status).toBe(403);
    expect((await boss.send("/demo/empty", CONFIRM)).status).toBe(200);
    expect((await boss.send("/commands", { type: "setup", record: { kind: "person", id: null, name: "Salma", role: "merchandiser", factoryId: null } })).status).toBe(200);
    const salma = ((await boss.json("/state")) as { rows: { personas: { id: string; name: string }[] } }).rows.personas.find((p) => p.name === "Salma")!;
    expect(await me(boss, salma.id)).toBe("manager");
  });

  test("the manager gives and takes access; nobody else can", async () => {
    const boss = await first();
    const given = (await boss.json("/accounts", { do: "give", personaId: "jahid", username: "jahid" })) as { password: string };
    const jahid = browser();
    await jahid.send("/sign-in", { username: "jahid", password: given.password });
    await jahid.send("/password", { current: given.password, next: PASSWORD });
    expect((await jahid.send("/accounts")).status).toBe(403);
    expect((await jahid.send("/accounts", { do: "give", personaId: "manager", username: "jahid2" })).status).toBe(403);
    expect((await boss.send("/accounts", { do: "give", personaId: "nadia", username: "jahid" })).status).toBe(409);
    expect((await boss.send("/accounts", { do: "take", personaId: "manager" })).status).toBe(400);
    expect((await boss.send("/accounts", { do: "take", personaId: "jahid" })).status).toBe(200);
    expect((await jahid.send("/state")).status).toBe(401);
    expect((await jahid.send("/sign-in", { username: "jahid", password: PASSWORD })).status).toBe(401);
    expect(JSON.stringify(await boss.json("/accounts"))).not.toMatch(/hash|\./i);
  });

  test("a wipe keeps the manager who did it signed in, and nobody who is gone", async () => {
    const boss = await first();
    const nadia = await join_("nadia", "nadia");
    await boss.send("/demo/empty", CONFIRM);
    expect([(await boss.send("/state")).status, (await nadia.send("/state")).status]).toEqual([200, 401]);
    /* A second manager loads the sample: they carry on as its manager. */
    await boss.send("/commands", { type: "setup", record: { kind: "person", id: null, name: "Second", role: "manager", factoryId: null } });
    const second = ((await boss.json("/state")) as { rows: { personas: { id: string; name: string }[] } }).rows.personas.find((p) => p.name === "Second")!;
    const b = await join_(second.id, "second", "10.0.0.9");
    expect((await b.send("/demo/reset", CONFIRM)).status).toBe(200);
    expect([(await b.send("/state")).status, (await boss.send("/state")).status]).toEqual([200, 401]);
  });
});

describe("backup", () => {
  const REPLACE = { "x-confirm": "replace all records" };
  test("a backup puts every record back and holds no passwords", async () => {
    const boss = await first();
    const before = (await boss.json("/state")) as { rows: object };
    const file = new Uint8Array(await (await boss.send("/backup")).arrayBuffer());
    expect(gunzipSync(file).toString()).not.toMatch(/password|username|token/i);
    await boss.send("/demo/empty", CONFIRM);
    expect((await boss.send("/restore", file)).status).toBe(400);
    expect((await boss.send("/restore", file, REPLACE)).status).toBe(200);
    expect(((await boss.json("/state")) as { rows: object }).rows).toEqual(before.rows);
    expect((await boss.send("/commands", { type: "setup", record: { kind: "buyer", id: null, name: "After" } })).status).toBe(200);
  });

  test("a damaged or foreign file changes nothing", async () => {
    const boss = await first();
    const good = JSON.parse(gunzipSync(new Uint8Array(await (await boss.send("/backup")).arrayBuffer())).toString());
    const attempt = async (change: (b: typeof good) => void) => {
      const copy = structuredClone(good);
      change(copy);
      return ((await boss.json("/restore", new Uint8Array(gzipSync(JSON.stringify(copy))), REPLACE)) as { error?: string }).error;
    };
    expect(((await boss.json("/restore", new Uint8Array([1, 2, 3]), REPLACE)) as { error: string }).error).toMatch(/not a Meridian backup/);
    expect(await attempt((b) => (b.tables.accounts = []))).toMatch(/different version/);
    expect(await attempt((b) => (b.tables.orders[0].qty = "many"))).toMatch(/wrong qty/);
    expect(await attempt((b) => (b.tables.orders[0].buyerId = "ghost"))).toMatch(/do not fit together/);
    expect(await attempt((b) => (b.tables.personas = b.tables.personas.filter((p: { id: string }) => p.id !== "manager")))).toMatch(/locked out/);
    expect(((await boss.json("/state")) as { rows: { orders: unknown[] } }).rows.orders).toHaveLength(20);
  });
});
