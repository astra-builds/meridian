/* Voice token auth, money-free scoped summary, zero-mutation preview, and strict
   server-side read-only enforcement for Pipecat voice sessions. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Command } from "../shared/commands.js";
import { giveAccess, takeAccess } from "./auth/accounts.js";
import { mintVoiceToken, verifyVoiceToken } from "./auth/voiceToken.js";
import { Db, migrateDb, openDb } from "./db/client.js";
import { accounts, productionReports, sessions, signInAttempts } from "./db/schema.js";
import { seedDb } from "./db/seed.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-voice-"));
const START = Date.parse("2026-12-21T04:00:00Z");
const PASSWORD = "a long enough phrase";
let now = START;
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  process.env.VOICE_TOKEN_SECRET = "test-voice-secret-at-least-32-bytes-long";
  db = openDb(`file:${join(dir, "voice.db")}`);
  await migrateDb(db);
  app = createApp(db, { llm: null, now: () => now, openSetup: true });
});
afterAll(() => {
  delete process.env.VOICE_TOKEN_SECRET;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  now = START;
  await seedDb(db);
  for (const t of [accounts, sessions, signInAttempts]) await db.delete(t);
});

function browser() {
  let cookie = "";
  const send = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await app.request(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "x-meridian": "1", "Content-Type": "application/json", cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return response;
  };
  return { send, json: async <T>(path: string, body?: unknown, headers?: Record<string, string>) => (await send(path, body, headers)).json() as Promise<T> };
}

const firstManager = async () => {
  const b = browser();
  expect((await b.send("/first-account", { username: "farid", password: PASSWORD })).status).toBe(200);
  return b;
};

const joinAs = async (personaId: string, username: string) => {
  const temp = await giveAccess(db, personaId, username);
  const b = browser();
  expect((await b.send("/sign-in", { username, password: temp })).status).toBe(200);
  expect((await b.send("/password", { current: temp, next: PASSWORD })).status).toBe(200);
  return b;
};

const bearer = (token: string) => (path: string, data?: unknown) =>
  app.request(`/api${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "x-meridian": "1", "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });

test("voice tokens verify HMAC, expiry, and fail immediately on sign-out or revoked access", async () => {
  const secret = process.env.VOICE_TOKEN_SECRET!;
  const tok = mintVoiceToken({ sid: "s1", accountId: "manager", personaId: "manager", exp: START + 60_000 }, secret);
  expect(verifyVoiceToken(tok, secret, START)).toMatchObject({ accountId: "manager" });
  expect(verifyVoiceToken(`${tok}x`, secret, START)).toBeNull();
  expect(verifyVoiceToken(tok, secret, START + 60_000)).toBeNull();

  const boss = await firstManager();
  const nadia = await joinAs("nadia", "nadia");

  /* Unauthenticated and AI_MODE=off are rejected. */
  expect((await browser().send("/voice/token", {})).status).toBe(401);
  expect((await boss.send("/demo/ai-mode", { mode: "off" })).status).toBe(200);
  expect((await nadia.send("/voice/token", {})).status).toBe(409);
  expect((await boss.send("/demo/ai-mode", { mode: "live" })).status).toBe(200);

  const { token } = await nadia.json<{ token: string }>("/voice/token", {});
  const callVoice = bearer(token);
  expect((await callVoice("/voice/summary")).status).toBe(200);

  /* Cannot mint a second voice token from a voice token. */
  expect((await callVoice("/voice/token", {})).status).toBe(403);

  /* Revoking access immediately invalidates the active voice token. */
  await takeAccess(db, "nadia");
  expect((await callVoice("/voice/summary")).status).toBe(401);

  /* Signing out invalidates the manager's voice token immediately. */
  const { token: bossToken } = await boss.json<{ token: string }>("/voice/token", {});
  expect((await bearer(bossToken)("/voice/summary")).status).toBe(200);
  await boss.send("/sign-out", {});
  expect((await bearer(bossToken)("/voice/summary")).status).toBe(401);
});

test("GET /api/voice/summary enforces persona scope and strips all stored money/rates/FOB", async () => {
  const boss = await firstManager();
  const jahid = await joinAs("jahid", "jahid");
  const rafi = await joinAs("rafi", "rafi");

  /* Put PO-2048 at risk so options + computed costs exist on the server. */
  const nadia = await joinAs("nadia", "nadia");
  expect(
    (
      await nadia.send("/commands", {
        type: "promise",
        requirementId: "mat-po-2048-olive",
        qty: 4000,
        date: "2026-12-28",
        via: "phone",
        note: "",
        replaces: "mat-po-2048-olive-eta",
      })
    ).status,
  ).toBe(200);

  /* Operator gets only own factory orders and zero options/conditions/decisions/money. */
  const { token: opTok } = await jahid.json<{ token: string }>("/voice/token", {});
  const opSummary = (await (await bearer(opTok)("/voice/summary")).json()) as { orders: Record<string, unknown>[] };
  const opRaw = JSON.stringify(opSummary);
  expect(opRaw).not.toMatch(/\$|addedCost|breakEven|fob|air_rate|sea_rate|overtime_cost/i);
  expect(opSummary.orders[0]).not.toHaveProperty("options");
  expect(opSummary.orders[0]).not.toHaveProperty("conditions");
  expect(opSummary.orders[0]).not.toHaveProperty("decision");

  /* Merchandiser sees only own orders and still receives zero stored money fields. */
  const { token: rafiTok } = await rafi.json<{ token: string }>("/voice/token", {});
  const rafiSummary = (await (await bearer(rafiTok)("/voice/summary")).json()) as { orders: { poNumber: string }[] };
  expect(rafiSummary.orders.map((o) => o.poNumber)).not.toContain("PO-2048");

  /* Manager sees options & rankings, with zero stored dollar costs, rates, or FOB. */
  const { token: bossTok } = await boss.json<{ token: string }>("/voice/token", {});
  const bossSummary = (await (await bearer(bossTok)("/voice/summary")).json()) as { orders: { poNumber: string; options?: { lowestCost: string[]; options: unknown[] } }[] };
  const po2048 = bossSummary.orders.find((o) => o.poNumber === "PO-2048")!;
  expect(po2048.options?.options.length).toBeGreaterThan(0);
  expect(JSON.stringify(bossSummary)).not.toMatch(/\$|addedCost|breakEven|57600|57,600|fob_per_piece|air_rate_per_kg|sea_rate_per_kg|overtime_cost_per_line_hour/i);
});

test("POST /api/voice/preview validates without mutating DB, and voice tokens cannot write or run admin routes", async () => {
  const boss = await firstManager();
  const jahid = await joinAs("jahid", "jahid");
  const { token: opTok } = await jahid.json<{ token: string }>("/voice/token", {});
  const { token: bossTok } = await boss.json<{ token: string }>("/voice/token", {});
  const opVoice = bearer(opTok);
  const bossVoice = bearer(bossTok);

  const beforeState = await boss.json<{ version: string }>("/state");
  const beforeReports = await db.select().from(productionReports);

  const validReport: Command = {
    type: "report",
    po: "PO-2048",
    draft: { stage: "packing", lineId: "dhk3-packing", reportDate: "2026-12-21", good: 1850, reject: 0, rework: 0, downtimeMin: 0 },
  };
  const previewRes = await opVoice("/voice/preview", validReport);
  expect(previewRes.status).toBe(200);
  const preview = (await previewRes.json()) as { ok: boolean; summary: string; preview: { stageProgress: string } };
  expect(preview.ok).toBe(true);
  expect(preview.summary).toContain("1,850");
  expect(preview.preview.stageProgress).toMatch(/35% → 45%/);

  /* Zero DB mutation after preview. */
  expect((await boss.json<{ version: string }>("/state")).version).toBe(beforeState.version);
  expect(await db.select().from(productionReports)).toHaveLength(beforeReports.length);

  /* Typo and unauthorized role are caught cleanly by preview. */
  const typoRes = await opVoice("/voice/preview", {
    type: "report",
    po: "PO-2048",
    draft: { stage: "packing", lineId: "dhk3-packing", reportDate: "2026-12-21", good: 18500, reject: 0, rework: 0, downtimeMin: 0 },
  });
  expect(typoRes.status).toBe(400);
  expect(((await typoRes.json()) as { error: string }).error).toMatch(/above the order's 18,000/);

  const forbiddenPreview = await opVoice("/voice/preview", { type: "decision", po: "PO-2048", option: "air" });
  expect(forbiddenPreview.status).toBe(403);

  /* Server enforces click-only Invariant 6: voice tokens are blocked from /commands and admin routes. */
  expect((await opVoice("/commands", validReport)).status).toBe(403);
  expect((await bossVoice("/commands", { type: "setup", record: { kind: "buyer", id: null, name: "Blocked" } })).status).toBe(403);
  for (const path of ["/demo/reset", "/demo/empty", "/demo/ai-mode", "/accounts", "/password", "/restore"]) {
    expect((await bossVoice(path, {})).status).toBe(403);
  }
  expect((await bossVoice("/backup")).status).toBe(403);
});

test("voice summary exposes merchandisers & holidays, and preview validates order_create without saving", async () => {
  const boss = await firstManager();
  const jahid = await joinAs("jahid", "jahid");
  const { token: bossTok } = await boss.json<{ token: string }>("/voice/token", {});
  const { token: opTok } = await jahid.json<{ token: string }>("/voice/token", {});
  const bossVoice = bearer(bossTok);
  const opVoice = bearer(opTok);

  const summary = (await (await bossVoice("/voice/summary")).json()) as {
    merchandisers: { id: string; name: string }[];
    holidays: { date: string; name: string }[];
    buyers: { id: string; name: string }[];
    factories: { id: string; name: string }[];
  };
  expect(summary.merchandisers.length).toBeGreaterThan(0);
  expect(summary.holidays.length).toBeGreaterThan(0);
  expect(JSON.stringify(summary)).not.toMatch(/\$|addedCost|breakEven|fob_per_piece|air_rate_per_kg|sea_rate_per_kg/i);

  const createCmd: Command = {
    type: "order_create",
    order: {
      poNumber: "PO-2999",
      buyerId: summary.buyers[0].id,
      merchandiserId: summary.merchandisers[0].id,
      factoryId: summary.factories[0].id,
      style: "Denim overshirt",
      qty: 4000,
      exFactoryDate: "2027-01-12",
      colours: [],
      materials: [],
      stages: [
        { stage: "cutting", start: "2026-12-28", daily: 500 },
        { stage: "sewing", start: "2026-12-31", daily: 500 },
        { stage: "finishing", start: "2027-01-03", daily: 500 },
        { stage: "packing", start: "2027-01-04", daily: 500 },
      ],
      shipment: { route: "CGP → HAM", vessel: "To be named", cutoff: "2027-01-14", etd: "2027-01-16", mode: "sea", rest: null, next: null },
    },
  };

  const beforeState = await boss.json<{ version: string }>("/state");
  const okRes = await bossVoice("/voice/preview", createCmd);
  expect(okRes.status).toBe(200);
  const preview = (await okRes.json()) as { ok: boolean; po: string; summary: string };
  expect(preview.ok).toBe(true);
  expect(preview.po).toBe("PO-2999");
  expect(preview.summary).toContain("Denim overshirt");
  expect((await boss.json<{ version: string }>("/state")).version).toBe(beforeState.version);

  const opRes = await opVoice("/voice/preview", createCmd);
  expect(opRes.status).toBe(403);
});
