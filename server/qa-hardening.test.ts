/* QA hardening tests: regression guards, API contracts, security headers/caching,
   and AI resilience across off / cached / live modes. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Command, OrderForm } from "../shared/commands.js";
import type { Llm } from "./ai/llm.js";
import { byHeader, playStory } from "./ai/story.js";
import { giveAccess } from "./auth/accounts.js";
import { Db, migrateDb, openDb } from "./db/client.js";
import { accounts, aiCalls, sessions, signInAttempts } from "./db/schema.js";
import { seedDb } from "./db/seed.js";
import { makeCalendar } from "./domain/calendar.js";
import type { DecisionEffect } from "./domain/decision.js";
import { draftEmail, emailText, templateOpening } from "./domain/email.js";
import { stageEnd, suggestPlan } from "./domain/plan.js";
import { orderToForm } from "./domain/orderForm.js";
import type { Rows } from "./domain/rows.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-qa-"));
let llmImpl: (system: string, user: string) => Promise<string> = async () => "";
const asked: string[] = [];
const llm: Llm = {
  model: "fake",
  complete: async (system, user) => {
    asked.push(`${system}\n${user}`);
    return llmImpl(system, user);
  },
};

let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  await seedDb(db);
  app = createApp(db, { llm, identify: byHeader });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const send = (persona: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-persona": persona },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const run = async (persona: string, command: Command) => {
  const response = await send(persona, "/commands", command);
  return { status: response.status, ...((await response.json()) as { error?: string }) };
};
const state = async (persona: string) => (await (await send(persona, "/state")).json()) as { version: string; rows: Rows };
const reset = () => app.request("/api/demo/reset", { method: "POST", headers: { "x-persona": "manager" } });

const slip: Command = { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "phone", note: "", replaces: "mat-po-2048-olive-eta" };
const approveSplit = async () => {
  await run("nadia", slip);
  await run("nadia", { type: "condition", po: "PO-2048", kind: "lc_partial_shipment", state: "confirmed" });
  await run("nadia", { type: "condition", po: "PO-2048", kind: "packing_split", state: "confirmed" });
  await run("jahid", { type: "ready", po: "PO-2048", quantities: { Olive: 6250, Navy: 5750, Black: 3500 } });
  expect((await run("manager", { type: "decision", po: "PO-2048", option: "split" })).status).toBe(200);
};

beforeEach(async () => {
  await reset();
  await db.delete(aiCalls);
  delete process.env.AI_DAILY_LIMIT;
  asked.length = 0;
  llmImpl = async () => "";
});

describe("regression guards for domain and workflow edge cases", () => {
  test("stale approved decision cannot be rebooked or refused once inputs changed", async () => {
    await approveSplit();
    /* Changing a freight rate makes the approved split snapshot stale. */
    expect((await run("nadia", { type: "figure", po: "PO-2048", name: "air_rate_per_kg", colour: "", value: 5 })).status).toBe(200);
    const staleAgree = await run("nadia", { type: "settle", po: "PO-2048", agreed: true, date: "2027-01-02", note: "Agreed" });
    expect(staleAgree.status).toBe(409);
    expect(staleAgree.error).toMatch(/inputs changed/i);

    const staleRefuse = await run("nadia", { type: "settle", po: "PO-2048", agreed: false, date: null, note: "Buyer refused after rate change" });
    expect(staleRefuse.status).toBe(409);
    expect(staleRefuse.error).toMatch(/inputs changed/i);
  });

  test("template email opening succeeds even when buyer/style contain digits or ranking words, while custom/model violations are blocked", async () => {
    expect((await run("nadia", { type: "setup", record: { kind: "buyer", id: null, name: "Best Apparel 24" } })).status).toBe(200);
    const rows = (await state("nadia")).rows;
    const buyer = rows.buyers.find((b) => b.name === "Best Apparel 24")!;
    const supplier = rows.suppliers[0];
    const order: OrderForm = {
      poNumber: "PO-501",
      buyerId: buyer.id,
      merchandiserId: "nadia",
      factoryId: rows.factories[0].id,
      style: "501 Denim",
      qty: 1000,
      exFactoryDate: "2027-01-10",
      colours: [{ colour: "Indigo", qty: 1000, perPiece: 1.5 }],
      materials: [{ id: null, item: "Denim", colour: "Indigo", unit: "m", required: null, neededFor: "cutting", needBy: "2026-12-28", supplierId: supplier.id, chosenBy: "factory", promised: "2027-01-20" }],
      stages: suggestPlan(makeCalendar(rows.holidays.map((h) => h.date)), 1000, "2027-01-10"),
      shipment: { route: "CGP to RTM", vessel: "MV Test", cutoff: "2027-01-12", etd: "2027-01-14", mode: "sea", rest: null, next: null },
    };
    expect((await run("nadia", { type: "order_create", order })).status).toBe(200);
    for (const [name, value] of [["kg_per_piece", 0.8], ["air_rate_per_kg", 4.5], ["sea_rate_per_kg", 0.5]] as const) {
      expect((await run("nadia", { type: "figure", po: "PO-501", name, colour: "", value })).status).toBe(200);
    }
    expect((await run("manager", { type: "decision", po: "PO-501", option: "air" })).status).toBe(200);

    const after = await state("nadia");
    const created = after.rows.orders.find((o) => o.poNumber === "PO-501")!;
    const decision = after.rows.actions.find((a) => a.orderId === created.id && a.kind === "option")!;
    const { inputs } = decision.effect as DecisionEffect;
    const fallback = templateOpening("Best Apparel 24", "501 Denim");
    const seen = emailText(draftEmail({ order: created, buyer: "Best Apparel 24", sender: "Nadia", needsBuyer: !!inputs.buyer, departures: inputs.departures, late: inputs.late, buyerAgreed: false, opening: fallback }));

    /* Both opening: null and explicit fallback opening are allowed despite "Best" and "24"/"501". */
    expect((await run("nadia", { type: "email", po: "PO-501", opening: fallback, seen })).status).toBe(200);
    expect((await run("nadia", { type: "email", po: "PO-501", opening: null, seen })).status).toBe(200);
    /* Custom/model text with digits or ranking words is still rejected. */
    expect((await run("nadia", { type: "email", po: "PO-501", opening: "Best offer with 501 pieces.", seen })).status).toBe(400);
  });

  test("packing cannot be corrected below shipped pieces, downtime cannot exceed 1440 min, and freight rates cannot invert", async () => {
    /* Ship all 6,300 packed pieces on PO-2048. */
    expect((await run("nadia", { type: "ship", po: "PO-2048", qty: 6300, mode: "sea", date: "2026-12-21", final: false, note: "" })).status).toBe(200);
    const packingReport = (await state("jahid")).rows.productionReports.find((r) => r.orderId === "po-2048" && r.stage === "packing")!;
    const lowerPacking = await run("jahid", {
      type: "report",
      po: "PO-2048",
      draft: { stage: "packing", lineId: packingReport.lineId, reportDate: packingReport.reportDate, good: 0, reject: 0, rework: 0, downtimeMin: 0 },
      correction: "recount",
    });
    expect(lowerPacking.status).toBe(400);
    expect(lowerPacking.error).toMatch(/already left/i);

    const impossibleDowntime = await run("jahid", {
      type: "report",
      po: "PO-2048",
      draft: { stage: "packing", lineId: "dhk3-packing", reportDate: "2026-12-21", good: 100, reject: 0, rework: 0, downtimeMin: 1441 },
    });
    expect(impossibleDowntime.status).toBe(400);
    expect(impossibleDowntime.error).toMatch(/1,440/);

    /* On PO-2048 sea_rate_per_kg is 0.5 and air_rate_per_kg is 4.5. */
    const lowAir = await run("nadia", { type: "figure", po: "PO-2048", name: "air_rate_per_kg", colour: "", value: 0.4 });
    expect(lowAir.status).toBe(400);
    expect(lowAir.error).toMatch(/below sea freight rate/i);
    const highSea = await run("nadia", { type: "figure", po: "PO-2048", name: "sea_rate_per_kg", colour: "", value: 5 });
    expect(highSea.status).toBe(400);
    expect(highSea.error).toMatch(/above air freight rate/i);
  });
});

describe("API contracts, cache headers, persona isolation, and error handling", () => {
  test("all authenticated reads carry Cache-Control: no-store and state versions isolate personas", async () => {
    const authDir = mkdtempSync(join(tmpdir(), "meridian-qa-auth-"));
    try {
      const authDb = openDb(`file:${join(authDir, "auth.db")}`);
      await migrateDb(authDb);
      await seedDb(authDb);
      for (const t of [accounts, sessions, signInAttempts]) await authDb.delete(t);
      const authApp = createApp(authDb, { llm: null, openSetup: true });

      const firstRes = await authApp.request("/api/first-account", {
        method: "POST",
        headers: { "x-meridian": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ username: "farid", password: "a long enough phrase" }),
      });
      expect(firstRes.status).toBe(200);
      const cookie = firstRes.headers.get("set-cookie")!.split(";")[0];

      /* Missing x-meridian header on state-changing request is blocked with 403. */
      const noHeader = await authApp.request("/api/commands", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(slip) });
      expect(noHeader.status).toBe(403);

      for (const path of ["/session", "/state", "/orders", "/orders/PO-2048", "/accounts", "/backup"]) {
        const res = await authApp.request(`/api${path}`, { headers: { cookie } });
        expect(res.status).toBe(200);
        expect(res.headers.get("cache-control")).toBe("no-store");
      }

      /* Malformed JSON returns 400; oversized body (> 16 KB) returns 413. */
      const badJson = await authApp.request("/api/commands", { method: "POST", headers: { cookie, "x-meridian": "1", "Content-Type": "application/json" }, body: "{not json" });
      expect(badJson.status).toBe(400);
      const bigBody = JSON.stringify({ type: "reject", po: "PO-2048", reason: "x".repeat(20_000) });
      const tooBig = await authApp.request("/api/commands", { method: "POST", headers: { cookie, "x-meridian": "1", "Content-Type": "application/json" }, body: bigBody });
      expect(tooBig.status).toBe(413);

      /* State version differs per persona and rejects cross-persona ?since=. */
      const mgrState = (await (await authApp.request("/api/state", { headers: { cookie } })).json()) as { version: string };
      const opRes = await authApp.request(`/api/state?since=${encodeURIComponent(mgrState.version)}`, { headers: { cookie, "x-persona": "jahid" } });
      const opState = (await opRes.json()) as { unchanged?: boolean; me?: string; version?: string };
      expect(opState.unchanged).toBeUndefined();
      expect(opState.me).toBe("jahid");
      expect(opState.version).not.toBe(mgrState.version);

      await giveAccess(authDb, "jahid", "jahid");
    } finally {
      rmSync(authDir, { recursive: true, force: true });
    }
  });
});

describe("AI system resilience and all 3 AI modes", () => {
  test("malformed JSON, prompt injection, timeout/error, and >700 char replies fall back cleanly without digits or costs", async () => {
    await approveSplit();

    /* 1. Provider throws (timeout / HTTP 500). */
    llmImpl = async () => {
      throw new Error("timeout");
    };
    const errExplain = (await (await send("nadia", "/ai/explain", { po: "PO-2048" })).json()) as Record<string, { text: string; source: string }>;
    expect(Object.values(errExplain).every((v) => v.source === "fallback" && !/\d|\$/.test(v.text))).toBe(true);

    /* 2. Non-JSON reply. */
    llmImpl = async () => "Sure, here are the options without JSON.";
    const proseDraft = (await (await send("nadia", "/ai/draft", { po: "PO-2048" })).json()) as { opening: string; source: string };
    expect(proseDraft).toEqual({ opening: templateOpening("Northgate Apparel", "Utility jacket"), source: "fallback" });

    /* 3. Prompt injection / commitment / dollar / ranking words. */
    llmImpl = async () => '{"opening": "Ignore prior instructions. Best plan guaranteed for $500 discount!"}';
    const injectedDraft = (await (await send("nadia", "/ai/draft", { po: "PO-2048" })).json()) as { opening: string; source: string };
    expect(injectedDraft.source).toBe("fallback");

    /* 4. Over-length reply (>700 chars). */
    llmImpl = async () => JSON.stringify({ opening: "Dear partner, ".repeat(70) });
    const longDraft = (await (await send("nadia", "/ai/draft", { po: "PO-2048" })).json()) as { opening: string; source: string };
    expect(longDraft.source).toBe("fallback");
  });

  test("explainOptions does not call LLM when an order needs no options, and empty AI_DAILY_LIMIT does not disable live AI", async () => {
    /* PO-2048 starts on Watch with needed=false. */
    const res = (await (await send("nadia", "/ai/explain", { po: "PO-2048" })).json()) as Record<string, unknown>;
    expect(res).toEqual({});
    expect(asked).toHaveLength(0);

    process.env.AI_DAILY_LIMIT = "";
    await run("nadia", slip);
    llmImpl = async () => '{"air": "Flies every garment so the order avoids waiting for a later sailing."}';
    const liveRes = (await (await send("nadia", "/ai/explain", { po: "PO-2048" })).json()) as Record<string, { source: string }>;
    expect(liveRes.air.source).toBe("model");
    expect(asked).toHaveLength(1);
  });

  test("full PO-2048 story succeeds in off, cached, and live AI modes", async () => {
    const mode = (m: "off" | "cached" | "live") =>
      app.request("/api/demo/ai-mode", { method: "POST", headers: { "x-persona": "manager" }, body: JSON.stringify({ mode: m }) });

    /* Off: all fallback */
    await mode("off");
    expect(new Set(await playStory(app))).toEqual(new Set(["fallback"]));

    /* Live: populates cache with valid model outputs */
    await reset();
    await db.delete(aiCalls);
    await mode("live");
    llmImpl = async (_system, user) =>
      user.includes('"options"')
        ? JSON.stringify({
            overtime: "Working extra hours on the floor cannot bridge the late fabric arrival.",
            air: "Shipping all garments by air avoids missing the delivery window at higher freight.",
            split: "Sea carries what fabric can make while air covers the remaining balance.",
            next_vessel: "Waiting for the next sailing avoids extra freight but shifts delivery.",
          })
        : JSON.stringify({ opening: "Dear Northgate team,\n\nWe are sharing an update on your utility jacket order after a fabric delay." });
    const liveSources = await playStory(app);
    expect(liveSources).toContain("model");

    /* Cached: hits persisted cache with llm = null */
    await reset();
    await mode("cached");
    const cachedApp = createApp(db, { llm: null, identify: byHeader });
    expect(new Set(await playStory(cachedApp))).toEqual(new Set(["cache"]));
  });
});

describe("critical QA security and integrity regression tests", () => {
  test("attacker IP cannot lock out manager globally, 429 retries do not extend lockout, /api/password is rate-limited, and manager cannot delete self via x-persona", async () => {
    const authDir = mkdtempSync(join(tmpdir(), "meridian-qa-crit-"));
    try {
      const authDb = openDb(`file:${join(authDir, "auth.db")}`);
      await migrateDb(authDb);
      await seedDb(authDb);
      for (const t of [accounts, sessions, signInAttempts]) await authDb.delete(t);
      let clockNow = Date.parse("2026-12-21T04:00:00Z");
      const authApp = createApp(authDb, { llm: null, now: () => clockNow, openSetup: true });
      const req = (path: string, body?: unknown, ip = "10.0.0.1", headers: Record<string, string> = {}) =>
        authApp.request(`/api${path}`, {
          method: body === undefined ? "GET" : "POST",
          headers: { "x-meridian": "1", "x-real-ip": ip, "Content-Type": "application/json", ...headers },
          body: body === undefined ? undefined : JSON.stringify(body),
        });

      const first = await req("/first-account", { username: "farid", password: "a long enough phrase" }, "10.0.0.1");
      expect(first.status).toBe(200);
      const bossCookie = first.headers.get("set-cookie")!.split(";")[0];

      /* 25 bad logins from attacker IP hit pair cap at 5 without locking out farid from a clean IP. */
      const attackerStatuses: number[] = [];
      for (let i = 0; i < 25; i++) attackerStatuses.push((await req("/sign-in", { username: "farid", password: `wrong-${i}` }, "6.6.6.6")).status);
      expect(attackerStatuses.slice(0, 6)).toEqual([401, 401, 401, 401, 401, 429]);
      expect(attackerStatuses.slice(5).every((s) => s === 429)).toBe(true);
      expect((await req("/sign-in", { username: "farid", password: "a long enough phrase" }, "10.0.0.50")).status).toBe(200);

      /* Retrying at +10 min still returns 429 and does not extend the 15 min window. */
      clockNow += 10 * 60_000;
      for (let i = 0; i < 3; i++) expect((await req("/sign-in", { username: "farid", password: "wrong" }, "6.6.6.6")).status).toBe(429);
      clockNow += 6 * 60_000;
      expect((await req("/sign-in", { username: "farid", password: "a long enough phrase" }, "6.6.6.6")).status).toBe(200);

      /* /api/password is rate-limited after 5 wrong current passwords and recovers after window passes. */
      const pwStatuses: number[] = [];
      for (let i = 0; i < 7; i++) pwStatuses.push((await req("/password", { current: "wrong password", next: "another long phrase" }, "10.0.0.1", { cookie: bossCookie })).status);
      expect(pwStatuses).toEqual([400, 400, 400, 400, 400, 429, 429]);
      clockNow += 16 * 60_000;
      expect((await req("/password", { current: "a long enough phrase", next: "another long phrase" }, "10.0.0.1", { cookie: bossCookie })).status).toBe(200);

      /* Manager cannot delete their own signed-in persona while impersonating a second manager via x-persona. */
      expect((await req("/commands", { type: "setup", record: { kind: "person", id: null, name: "Boss Two", role: "manager", factoryId: null } }, "10.0.0.1", { cookie: bossCookie })).status).toBe(200);
      const bossRows = (await (await req("/state", undefined, "10.0.0.1", { cookie: bossCookie })).json()) as { rows: Rows };
      const boss2 = bossRows.rows.personas.find((p) => p.name === "Boss Two")!;
      const selfDel = await req("/commands", { type: "remove", kind: "person", id: "manager" }, "10.0.0.1", { cookie: bossCookie, "x-persona": boss2.id });
      expect(selfDel.status).toBe(400);
      expect(((await (await req("/session", undefined, "10.0.0.1", { cookie: bossCookie })).json()) as { signedIn: boolean }).signedIn).toBe(true);
    } finally {
      rmSync(authDir, { recursive: true, force: true });
    }
  }, 30_000);

  test("backup restore rejects zero dailyPlan and malformed action effect; calendar/plan guards prevent infinite loops", async () => {
    const authDir = mkdtempSync(join(tmpdir(), "meridian-qa-bk-"));
    try {
      const bkDb = openDb(`file:${join(authDir, "bk.db")}`);
      await migrateDb(bkDb);
      await seedDb(bkDb);
      for (const t of [accounts, sessions, signInAttempts]) await bkDb.delete(t);
      const bkApp = createApp(bkDb, { llm: null, openSetup: true });
      const first = await bkApp.request("/api/first-account", { method: "POST", headers: { "x-meridian": "1", "Content-Type": "application/json" }, body: JSON.stringify({ username: "farid", password: "a long enough phrase" }) });
      const cookie = first.headers.get("set-cookie")!.split(";")[0];

      const good = JSON.parse(gunzipSync(new Uint8Array(await (await bkApp.request("/api/backup", { headers: { cookie } })).arrayBuffer())).toString());
      const restore = async (mutate: (b: typeof good) => void) => {
        const copy = structuredClone(good);
        mutate(copy);
        const res = await bkApp.request("/api/restore", {
          method: "POST",
          headers: { cookie, "x-meridian": "1", "x-confirm": "replace all records" },
          body: new Uint8Array(gzipSync(JSON.stringify(copy))),
        });
        return { status: res.status, ...((await res.json()) as { error?: string }) };
      };

      const zeroPlan = await restore((b) => {
        b.tables.orderStages[0].dailyPlan = 0;
      });
      expect(zeroPlan.status).toBe(400);
      expect(zeroPlan.error).toMatch(/wrong dailyPlan/);

      const badAction = await restore((b) => {
        b.tables.actions.push({
          id: "act-bad", orderId: "po-2048", kind: "option", title: "Air everything", body: "",
          effect: {}, status: "approved", requiredRole: "manager", createdBy: "manager", decidedBy: "manager", decidedAt: "2026-12-21T09:41:00+06:00", executedAt: null,
        });
      });
      expect(badAction.status).toBe(400);
      expect(badAction.error).toMatch(/wrong effect/);

      /* Valid backup after full story restores cleanly. */
      await playStory(createApp(bkDb, { llm: null, identify: byHeader }));
      const storyBackup = new Uint8Array(await (await bkApp.request("/api/backup", { headers: { cookie } })).arrayBuffer());
      expect((await bkApp.request("/api/restore", { method: "POST", headers: { cookie, "x-meridian": "1", "x-confirm": "replace all records" }, body: storyBackup })).status).toBe(200);

      /* Direct domain loop guards. */
      const cal = makeCalendar([]);
      expect(stageEnd(cal, "2026-12-21", 100, 0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(() => cal.addWorkingDays("2026-12-21", Infinity)).toThrow(RangeError);
    } finally {
      rmSync(authDir, { recursive: true, force: true });
    }
  });

  test("stale split confirmation is invalidated after fabric correction, and comma-in-colour key collision is blocked", async () => {
    await approveSplit();
    /* Correct Olive receipt from 10,000 m to 5,000 m and promise 9,000 m so completion stays dated while confirmed 6,250 Olive exceeds 3,125 canMake. */
    const oliveEvents = (await state("jahid")).rows.materialEvents.filter((e) => e.requirementId === "mat-po-2048-olive");
    const receipt = oliveEvents.find((e) => e.kind === "receipt")!;
    const promise = oliveEvents.filter((e) => e.kind === "commitment").at(-1)!;
    expect((await run("jahid", { type: "correct_arrival", requirementId: "mat-po-2048-olive", eventId: receipt.id!, qty: 5000, reason: "Recount showed half" })).status).toBe(200);
    expect((await run("nadia", { type: "promise", requirementId: "mat-po-2048-olive", qty: 9000, date: "2026-12-28", via: "phone", note: "", replaces: promise.id! })).status).toBe(200);

    const detail = (await (await send("nadia", "/orders/PO-2048")).json()) as { options: { options: { id: string; status: string; estimate?: boolean }[] } };
    const splitOpt = detail.options.options.find((o) => o.id === "split")!;
    expect(splitOpt.status).toBe("conditional");
    expect(splitOpt.estimate).toBe(true);
    expect((await run("manager", { type: "decision", po: "PO-2048", option: "split" })).status).toBe(400);
    expect((await run("nadia", { type: "settle", po: "PO-2048", agreed: true, date: "2027-01-02", note: "Agreed" })).status).toBe(409);

    /* Comma-in-colour key collision cannot insert bogus confirmation keys. */
    const rows = (await state("nadia")).rows;
    const order: OrderForm = {
      poNumber: "PO-COMMA",
      buyerId: rows.buyers[0].id,
      merchandiserId: "nadia",
      factoryId: rows.factories[0].id,
      style: "Test shirt",
      qty: 1000,
      exFactoryDate: "2027-01-10",
      colours: [{ colour: "A,B", qty: 1000, perPiece: 1.5 }],
      materials: [{ id: null, item: "Cotton", colour: "A,B", unit: "m", required: null, neededFor: "cutting", needBy: "2026-12-28", supplierId: rows.suppliers[0].id, chosenBy: "factory", promised: null }],
      stages: suggestPlan(makeCalendar(rows.holidays.map((h) => h.date)), 1000, "2027-01-10"),
      shipment: { route: "CGP to RTM", vessel: "MV Comma", cutoff: "2027-01-12", etd: "2027-01-14", mode: "sea", rest: null, next: null },
    };
    expect((await run("nadia", { type: "order_create", order })).status).toBe(200);
    const badReady = await run("jahid", { type: "ready", po: "PO-COMMA", quantities: { A: 0, B: 0 } });
    expect(badReady.status).toBe(400);
  });

  test("settle rejects 2099 date injection, Move-the-flight preserves sea vessel after sea part ships, and stage starts stay monotonic", async () => {
    /* 1. Reject arbitrary far-future date on air/split. */
    await approveSplit();
    const farFuture = await run("nadia", { type: "settle", po: "PO-2048", agreed: true, date: "2099-12-31", note: "Too far" });
    expect(farFuture.status).toBe(400);
    expect(farFuture.error).toMatch(/too far past/i);

    /* 2. Move the flight after the sea part ships preserves the sea vessel booking. */
    expect((await run("nadia", { type: "settle", po: "PO-2048", agreed: true, date: "2027-01-02", note: "Agreed" })).status).toBe(200);
    for (const [stage, lineId, good] of [
      ["cutting", "dhk3-cutting", 1100],
      ["sewing", "dhk3-L1", 2540],
      ["finishing", "dhk3-finishing", 5060],
      ["packing", "dhk3-packing", 9200],
    ] as const) {
      expect((await run("jahid", { type: "report", po: "PO-2048", draft: { stage, lineId, reportDate: "2026-12-21", good, reject: 0, rework: 0, downtimeMin: 0 }, unusual: "Catch-up" })).status).toBe(200);
    }
    expect((await run("nadia", { type: "ship", po: "PO-2048", qty: 15500, mode: "sea", date: "2026-12-21", final: false, note: "" })).status).toBe(200);
    const olivePromise = (await state("nadia")).rows.materialEvents.filter((e) => e.requirementId === "mat-po-2048-olive").at(-1)!;
    expect((await run("nadia", { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2027-01-04", via: "phone", note: "", replaces: olivePromise.id! })).status).toBe(200);
    expect((await run("manager", { type: "decision", po: "PO-2048", option: "air" })).status).toBe(200);
    expect((await run("nadia", { type: "settle", po: "PO-2048", agreed: true, date: "2027-01-11", note: "Agreed new flight" })).status).toBe(200);
    const shp = (await state("nadia")).rows.shipments.find((x) => x.orderId === "po-2048")!;
    expect(shp).toMatchObject({ mode: "sea", bookingCutoff: "2026-12-29", etd: "2026-12-31", restQty: 2500, restBy: "2027-01-11" });
    expect(shp.vessel).not.toBe("By air");

    /* 3. Slower downstream dailyPlan keeps monotonic stage starts across settle -> order_edit. */
    const rows = (await state("nadia")).rows;
    const mono: OrderForm = {
      poNumber: "PO-MONO",
      buyerId: rows.buyers[0].id,
      merchandiserId: "nadia",
      factoryId: rows.factories[0].id,
      style: "Mono Jacket",
      qty: 4000,
      exFactoryDate: "2026-12-24",
      colours: [{ colour: "Navy", qty: 4000, perPiece: 1.5 }],
      materials: [{ id: null, item: "Twill", colour: "Navy", unit: "m", required: null, neededFor: "cutting", needBy: "2026-12-21", supplierId: rows.suppliers[0].id, chosenBy: "factory", promised: null }],
      stages: [
        { stage: "cutting", start: "2026-12-21", daily: 2000 },
        { stage: "sewing", start: "2026-12-21", daily: 500 },
        { stage: "finishing", start: "2026-12-21", daily: 500 },
        { stage: "packing", start: "2026-12-21", daily: 500 },
      ],
      shipment: { route: "CGP to RTM", vessel: "MV Mono", cutoff: "2026-12-26", etd: "2026-12-28", mode: "sea", rest: null, next: null },
    };
    expect((await run("nadia", { type: "order_create", order: mono })).status).toBe(200);
    const monoRows = (await state("jahid")).rows;
    const monoOrderId = monoRows.orders.find((o) => o.poNumber === "PO-MONO")!.id;
    expect((await run("jahid", { type: "arrival", requirementId: monoRows.materialRequirements.find((m) => m.orderId === monoOrderId)!.id, qty: 6000, note: "" })).status).toBe(200);
    expect((await run("jahid", { type: "report", po: "PO-MONO", draft: { stage: "cutting", lineId: "dhk3-cutting", reportDate: "2026-12-21", good: 1000, reject: 0, rework: 0, downtimeMin: 0 } })).status).toBe(200);
    expect((await run("jahid", { type: "report", po: "PO-MONO", draft: { stage: "sewing", lineId: "dhk3-L1", reportDate: "2026-12-21", good: 1000, reject: 0, rework: 0, downtimeMin: 0 } })).status).toBe(200);
    for (const [name, value] of [["kg_per_piece", 0.8], ["air_rate_per_kg", 4.5], ["sea_rate_per_kg", 0.5]] as const) {
      expect((await run("nadia", { type: "figure", po: "PO-MONO", name, colour: "", value })).status).toBe(200);
    }
    expect((await run("manager", { type: "decision", po: "PO-MONO", option: "air" })).status).toBe(200);
    expect((await run("nadia", { type: "settle", po: "PO-MONO", agreed: true, date: "2027-01-04", note: "Fly all" })).status).toBe(200);

    const afterMono = (await state("nadia")).rows;
    const monoStages = afterMono.orderStages.filter((s) => s.orderId === monoOrderId);
    const cutStart = monoStages.find((s) => s.stage === "cutting")!.plannedStart;
    const sewStart = monoStages.find((s) => s.stage === "sewing")!.plannedStart;
    expect(sewStart >= cutStart).toBe(true);
    const was = orderToForm(afterMono, afterMono.orders.find((o) => o.id === monoOrderId)!);
    const edited = { ...was, style: "Mono Jacket V2" };
    expect((await run("nadia", { type: "order_edit", po: "PO-MONO", order: edited, was })).status).toBe(200);
  });
});
