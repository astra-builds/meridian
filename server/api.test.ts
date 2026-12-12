import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { OrderDetail, Summary } from "../shared/dto.js";
import { Db, migrateDb, openDb } from "./db/client.js";
import { aiCalls } from "./db/schema.js";
import { buildSeed, seedDb } from "./db/seed.js";
import { couldBeMade } from "./domain/materials.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-api-"));
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  await seedDb(db);
  app = createApp(db);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const get = (path: string, persona?: string) => app.request(`/api${path}`, persona ? { headers: { cookie: `persona=${persona}` } } : {});

test("the seed is deterministic", () => expect(buildSeed()).toEqual(buildSeed()));

test("nothing is readable without a persona", async () => expect((await get("/orders")).status).toBe(401));

test("each role sees its own set of orders", async () => {
  const count = async (persona: string) => Summary.parse(await (await get("/summary", persona)).json()).counts.orders;
  expect(await count("manager")).toBe(20);
  expect(await count("nadia")).toBe(16);
  expect(await count("jahid")).toBeLessThan(20);
  expect(await count("rafi")).toBe(4);
});

test("a merchandiser gets 404 for another merchandiser's order", async () => {
  expect((await get("/orders/PO-2048", "rafi")).status).toBe(404);
  expect((await get("/orders/PO-2076", "nadia")).status).toBe(404);
  expect((await get("/orders/PO-2076", "rafi")).status).toBe(200);
});

test("PO-2048 shows the story's stage bars and covered colours before the promise slips", async () => {
  const detail = OrderDetail.parse(await (await get("/orders/PO-2048", "nadia")).json());
  expect(detail.order.stages.map((x) => x.pct)).toEqual([80, 72, 58, 35]);
  expect(detail.order.severity).toBeNull();
  expect(detail.materials.map((m) => m.shortByNeedBy)).toEqual([0, 0, 0, 0]);
});

test("fabric required is computed per colour, and the story's figures agree", async () => {
  const detail = OrderDetail.parse(await (await get("/orders/PO-2048", "nadia")).json());
  const colour = (name: string) => detail.materials.find((m) => m.colour === name)!;
  expect([colour("Olive").required, colour("Navy").required, colour("Black").required]).toEqual([14000, 9200, 5600]);
  const pieces = buildSeed().orderColours.map((c) => c.qty);
  expect(pieces.reduce((a, b) => a + b)).toBe(18000);
  /* 4,000 m of olive is missing: 2,500 jackets. The rest could be made. */
  const made = [["Olive", 8750], ["Navy", 5750], ["Black", 3500]].map(([name, qty]) => couldBeMade(colour(name as string).received, 1.6, qty as number));
  expect(made).toEqual([6250, 5750, 3500]);
});

test("reset restores the scenario and keeps the AI cache", async () => {
  await db.insert(aiCalls).values({ id: "x", task: "t", inputHash: "h", provider: "p", model: "m", status: "ok", createdAt: "2026-12-21T09:41:00+06:00" });
  expect((await app.request("/api/demo/reset", { method: "POST" })).status).toBe(200);
  expect(await db.select().from(aiCalls)).toHaveLength(1);
});
