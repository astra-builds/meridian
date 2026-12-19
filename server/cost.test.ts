/* Who pays: approvals, the request to the buyer and their answer, over the API. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Command } from "../shared/commands.js";
import { byHeader } from "./ai/story.js";
import { migrateDb, openDb, type Db } from "./db/client.js";
import { seedDb } from "./db/seed.js";
import { approvalsOf, causesOf } from "./domain/causes.js";
import { DEMO_TODAY } from "./domain/clock.js";
import { costBasis, costRequestOf, costRequestText, mostToAsk } from "./domain/costRequest.js";
import type { DecisionEffect } from "./domain/decision.js";
import { noticeText } from "./domain/evidence.js";
import type { Rows } from "./domain/rows.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-cost-"));
let db: Db;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  app = createApp(db, { llm: null, identify: byHeader });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => seedDb(db));

const run = async (who: string, command: Command) => {
  const r = await app.request("/api/commands", { method: "POST", headers: { "x-persona": who }, body: JSON.stringify(command) });
  return { status: r.status, ...((await r.json()) as { error?: string }) };
};
const rowsOf = async (who: string) => ((await (await app.request("/api/state", { headers: { "x-persona": who } })).json()) as { rows: Rows }).rows;
const po = "PO-2048";
const toDecision = async (option: "split" | "next_vessel" = "split") => {
  await run("nadia", { type: "promise", requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "phone", note: "", replaces: "mat-po-2048-olive-eta" });
  for (const kind of ["lc_partial_shipment", "packing_split", "lc_later_date"] as const) await run("nadia", { type: "condition", po, kind, state: "confirmed" });
  await run("jahid", { type: "ready", po, quantities: { Olive: 6250, Navy: 5750, Black: 3500 } });
  expect((await run("manager", { type: "decision", po, option })).status).toBe(200);
};
const textFor = async (amount: number) => {
  const rows = await rowsOf("manager");
  const order = rows.orders.find((o) => o.poNumber === po)!;
  const { inputs, causes } = costBasis(rows, order.id)!.effect as DecisionEffect;
  return costRequestText({ order, buyer: "Northgate Apparel", sender: "Nadia", inputs, causes: causes!, approvals: approvalsOf(rows, order.id, DEMO_TODAY), amount });
};
const request = async (who: string, amount = 8000) => run(who, { type: "cost_request", po, amount, seen: await textFor(amount) });

test("the request names the dates, both sides and the added cost, and no rate or price", async () => {
  await toDecision();
  const text = await textFor(4000);
  for (const part of ["Alba Fabrics changed its date", "Tue 22 Dec to Mon 28 Dec", "Sewing has made 12,960 of 15,000", "does not move the finish date", "2,500 pieces · by air", "$8,000", "cover $4,000", "Lab dip, olive"]) expect(text).toContain(part);
  for (const secret of ["$12", "4.5", "0.5", "$4.00", "0.8", "216,000", "margin"]) expect(text).not.toContain(secret);
  expect(text.toLowerCase()).not.toMatch(/proof|liable|fault|breach|caused|your side/);
  expect(text).toContain("not a statement about the contract");
});

test("the merchandiser prepares it, the manager approves it, and the answer is recorded once", async () => {
  await toDecision();
  expect((await request("nadia", 6000)).status).toBe(200);
  expect((await run("nadia", { type: "cost_reply", po, amount: 1, note: "ok" })).error).toContain("No approved request");
  expect((await request("manager", 6000)).status).toBe(200);
  expect((await request("manager", 6000)).status).toBe(409);
  expect((await run("nadia", { type: "cost_reply", po, amount: 7000, note: "ok" })).error).toContain("$6,000");
  expect((await run("manager", { type: "cost_reply", po, amount: 3000, note: "half" })).status).toBe(403);
  expect((await run("nadia", { type: "cost_reply", po, amount: 3000, note: "half" })).status).toBe(200);
  expect((await run("nadia", { type: "cost_reply", po, amount: 3000, note: "half" })).status).toBe(409);
  const rows = await rowsOf("nadia");
  const { request: sent, reply } = costRequestOf(rows, costBasis(rows, "po-2048")!.id!);
  expect([sent!.status, (reply!.effect as { amount: number }).amount]).toEqual(["approved", 3000]);
});

test("it can still be asked after the plan is booked", async () => {
  await toDecision();
  expect((await run("nadia", { type: "settle", po, agreed: true, date: "2027-01-02", note: "agreed" })).status).toBe(200);
  expect((await request("manager")).status).toBe(200);
});

test("there is nothing to ask when the factory chose the supplier, no cost was added, or the text is stale", async () => {
  await toDecision();
  const seen = await textFor(8000);
  expect((await run("manager", { type: "cost_request", po, amount: 7999, seen })).status).toBe(409);
  expect((await run("manager", { type: "cost_request", po, amount: 8001, seen })).error).toContain("no more than");
  const decision = costBasis(await rowsOf("manager"), "po-2048")!;
  const effect = decision.effect as DecisionEffect;
  expect(mostToAsk(decision)).toBe(8000);
  expect(mostToAsk({ ...decision, effect: { ...effect, causes: { ...effect.causes!, withoutBuyer: null } } })).toBeNull();
  /* A delay whose removal would not bring the finish forward supports nothing, and our own part is said. */
  const asked = (causes: Partial<NonNullable<DecisionEffect["causes"]>>) => ({ ...decision, effect: { ...effect, causes: { ...effect.causes!, ...causes } } });
  expect(mostToAsk(asked({ withoutBuyer: { likely: "2027-01-03", days: 7, makesVessel: true } }))).toBeNull();
  const order = (await rowsOf("manager")).orders.find((o) => o.poNumber === po)!;
  const text = (causes: Partial<NonNullable<DecisionEffect["causes"]>>) => costRequestText({ order, buyer: "N", sender: "Nadia", inputs: effect.inputs, causes: { ...effect.causes!, ...causes }, approvals: [], amount: 1 });
  expect(text({ oursAlone: true })).toContain("Without our own delays alone, the cut-off would also have been made.");
  expect(text({ oursAlone: false })).not.toContain("would also have been made");
  /* A decision kept with the earlier method still writes its request. */
  expect(text({ shared: undefined, oursAlone: undefined, causes: effect.causes!.causes.map(({ range: _, ...c }) => c) })).toContain("5 working days");
  /* A decision made before causes were kept. */
  expect(mostToAsk({ ...decision, effect: { inputs: effect.inputs } })).toBeNull();
  await seedDb(db);
  await toDecision("next_vessel");
  expect((await run("manager", { type: "cost_request", po, amount: 1, seen: "" })).error).toContain("no added cost");
});

test("the floor sees the approvals but no request, and cannot write either", async () => {
  await toDecision();
  await request("manager");
  const rows = await rowsOf("jahid");
  expect(rows.actions).toEqual([]);
  expect(rows.events.some((e) => e.type === "cost")).toBe(false);
  expect((await run("jahid", { type: "cost_request", po, amount: 1, seen: "" })).status).toBe(403);
  expect((await run("jahid", { type: "approval", po, item: "Trim card", sentOn: "2026-12-20", answerDue: "2026-12-23", answeredOn: null, replaces: null })).status).toBe(403);
  expect((await run("rafi", { type: "cost_request", po, amount: 1, seen: "" })).status).toBe(404);
});

test("an approval keeps what was asked; only the answer is added", async () => {
  const ask = { type: "approval" as const, po, item: "Trim card", sentOn: "2026-12-14", answerDue: "2026-12-17", answeredOn: null, replaces: null };
  expect((await run("nadia", { ...ask, answerDue: "2026-12-13" })).status).toBe(400);
  expect((await run("nadia", ask)).status).toBe(200);
  const find = async () => approvalsOf(await rowsOf("nadia"), "po-2048", DEMO_TODAY).find((a) => a.item === "Trim card")!;
  const { id } = await find();
  expect((await run("nadia", { ...ask, replaces: id, answeredOn: "2026-12-25" })).status).toBe(400);
  expect((await run("nadia", { ...ask, replaces: id, answerDue: "2026-12-14", answeredOn: "2026-12-20" })).status).toBe(200);
  expect(await find()).toMatchObject({ answerDue: "2026-12-17", answeredOn: "2026-12-20", lateDays: 2 });
  expect((await run("nadia", { ...ask, replaces: id, answeredOn: "2026-12-20" })).status).toBe(409);
});

test("a backup carries the request and the approvals, and one from before them still restores", async () => {
  await toDecision();
  await request("manager");
  const backup = async () => new Uint8Array(await (await app.request("/api/backup", { headers: { "x-persona": "manager" } })).arrayBuffer());
  const restore = async (body: Uint8Array) => (await app.request("/api/restore", { method: "POST", headers: { "x-persona": "manager", "x-confirm": "replace all records" }, body: body as BodyInit })).status;
  const now = await backup();
  await seedDb(db);
  expect(await restore(now)).toBe(200);
  expect((await rowsOf("manager")).actions.some((a) => a.kind === "cost_request")).toBe(true);
  const { gunzipSync, gzipSync } = await import("node:zlib");
  const old = JSON.parse(gunzipSync(now).toString());
  delete old.tables.approvals;
  for (const m of old.tables.materialRequirements) delete m.chosenBy;
  old.tables.actions = old.tables.actions.filter((a: { kind: string }) => a.kind === "option").map((a: { effect: { inputs: unknown } }) => ({ ...a, effect: { inputs: a.effect.inputs } }));
  expect(await restore(new Uint8Array(gzipSync(JSON.stringify(old))))).toBe(200);
  expect((await rowsOf("manager")).materialRequirements.every((m) => m.chosenBy === "factory")).toBe(true);
});

test("the merchandiser tells the buyer early, once, in the words they read", async () => {
  const slip = { type: "promise" as const, requirementId: "mat-po-2048-olive", qty: 4000, date: "2026-12-28", via: "message" as const, note: "next Monday", replaces: "mat-po-2048-olive-eta" };
  const text = async () => {
    const rows = await rowsOf("nadia");
    const order = rows.orders.find((o) => o.poNumber === po)!;
    return noticeText({ order, buyer: "Northgate Apparel", sender: "Nadia", causes: causesOf(rows, order, DEMO_TODAY)! });
  };
  await run("nadia", slip);
  const seen = await text();
  expect((await run("manager", { type: "notice", po, seen })).status).toBe(403);
  expect((await run("jahid", { type: "notice", po, seen })).status).toBe(403);
  expect((await run("rafi", { type: "notice", po, seen })).status).toBe(404);
  expect((await run("nadia", { type: "notice", po, seen: `${seen} ` })).status).toBe(409);
  expect((await run("nadia", { type: "notice", po: "PO-2060", seen })).status).toBe(400);
  expect((await run("nadia", { type: "notice", po, seen })).status).toBe(200);
  expect((await run("nadia", { type: "notice", po, seen })).status).toBe(409);
  expect((await rowsOf("jahid")).actions).toEqual([]);
  /* It is kept by a backup, and is not mistaken for a decision. */
  const body = new Uint8Array(await (await app.request("/api/backup", { headers: { "x-persona": "manager" } })).arrayBuffer());
  expect((await app.request("/api/restore", { method: "POST", headers: { "x-persona": "manager", "x-confirm": "replace all records" }, body: body as BodyInit })).status).toBe(200);
  const rows = await rowsOf("manager");
  expect([rows.actions.filter((a) => a.kind === "notice" && a.orderId === "po-2048").length, costBasis(rows, "po-2048")]).toEqual([1, null]);
});
