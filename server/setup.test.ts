/* A company starting from nothing: every record below is entered through the API. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Command, OrderForm, SetupRecord } from "../shared/commands.js";
import { byHeader } from "./ai/story.js";
import { Db, migrateDb, openDb } from "./db/client.js";
import { seedDb } from "./db/seed.js";
import { orderToForm } from "./domain/orderForm.js";
import { suggestPlan } from "./domain/plan.js";
import { makeCalendar } from "./domain/calendar.js";
import type { Rows } from "./domain/rows.js";
import { createApp } from "./index.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-setup-"));
let db: Db;
/* Monday 21 December 2026, 10:00 in Dhaka. */
const START = Date.parse("2026-12-21T04:00:00Z");
let now = START;
let app: ReturnType<typeof createApp>;
const CONFIRM = { confirm: "delete my data" };

beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  await seedDb(db);
  app = createApp(db, { llm: null, now: () => now, identify: byHeader });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const send = (persona: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method: body === undefined ? "GET" : "POST", headers: { "x-persona": persona }, body: body === undefined ? undefined : JSON.stringify(body) });
const run = async (persona: string, command: Command) => {
  const response = await send(persona, "/commands", command);
  return { status: response.status, ...((await response.json()) as { error?: string }) };
};
const rowsOf = async (persona: string) => ((await (await send(persona, "/state")).json()) as { rows: Rows }).rows;
const setup = (persona: string, record: SetupRecord) => run(persona, { type: "setup", record });

/** Names become ids here, so the tests read like the screens. */
let ids: Record<string, string>;
const refresh = async () => {
  const r = await rowsOf("manager");
  ids = Object.fromEntries([...r.buyers, ...r.suppliers, ...r.factories, ...r.personas].map((x) => [x.name, x.id]));
  return r;
};
const form = (over: Partial<OrderForm> = {}): OrderForm => ({
  poNumber: "A-100",
  buyerId: ids.Nordic,
  merchandiserId: ids.Salma,
  factoryId: ids["Savar Unit"],
  style: "Work shirt",
  qty: 8000,
  exFactoryDate: "2027-02-10",
  colours: [{ colour: "Blue", qty: 5000, perPiece: 1.5 }, { colour: "Grey", qty: 3000, perPiece: 1.5 }],
  materials: [
    { id: null, item: "Oxford", colour: "Blue", unit: "m", required: null, neededFor: "cutting", needBy: "2027-01-20", supplierId: ids.Meghna, chosenBy: "factory", promised: "2027-01-12" },
    { id: null, item: "Oxford", colour: "Grey", unit: "m", required: null, neededFor: "cutting", needBy: "2027-01-20", supplierId: ids.Meghna, chosenBy: "factory", promised: "2027-01-12" },
    { id: null, item: "Buttons", colour: null, unit: "pcs", required: 64000, neededFor: "sewing", needBy: "2027-01-25", supplierId: ids.Meghna, chosenBy: "factory", promised: "2027-01-14" },
  ],
  stages: suggestPlan(makeCalendar([]), 8000, "2027-02-10"),
  shipment: { route: "CGP to HAM", vessel: "To be named", cutoff: "2027-02-13", etd: "2027-02-16", mode: "sea", rest: null, next: { vessel: "To be named", cutoff: "2027-02-20", etd: "2027-02-23" } },
  ...over,
});

beforeEach(async () => {
  now = START;
  expect((await send("manager", "/demo/empty", CONFIRM)).status).toBe(200);
  expect((await setup("manager", { kind: "factory", id: null, name: "Savar Unit", sewingLines: 3 })).status).toBe(200);
  await refresh();
  await setup("manager", { kind: "buyer", id: null, name: "Nordic" });
  await setup("manager", { kind: "supplier", id: null, name: "Meghna", supplies: "fabric" });
  await setup("manager", { kind: "person", id: null, name: "Salma", role: "merchandiser", factoryId: null });
  await setup("manager", { kind: "person", id: null, name: "Badol", role: "operator", factoryId: ids["Savar Unit"] });
  await refresh();
});

test("an empty start holds one manager, and own records are not wiped by a plain reset", async () => {
  expect((await send("manager", "/demo/reset", {})).status).toBe(409);
  expect((await rowsOf("manager")).buyers.map((b) => b.name)).toEqual(["Nordic"]);
  expect((await send("manager", "/demo/empty", {})).status).toBe(400);
});

test("an order entered by hand is planned, promised, worked on and projected", async () => {
  expect(await run(ids.Salma, { type: "order_create", order: form() })).toEqual({ status: 200, ok: true });
  const r = await rowsOf(ids.Salma);
  expect(r.materialEvents.map((e) => e.qty)).toEqual([7500, 4500, 64000]);
  const detail = async () => (await (await send(ids.Salma, "/orders/A-100")).json()) as { severity: string; projected: { likely: string | null } };
  /* Cutting is planned for 26 January, so the projection follows the plan. */
  expect(await detail()).toMatchObject({ severity: "on_track", projected: { likely: "2027-02-10" } });
  for (const m of r.materialRequirements) expect((await run(ids.Badol, { type: "arrival", requirementId: m.id, qty: m.item === "Buttons" ? 64000 : m.colour === "Blue" ? 7500 : 4500, note: "" })).status).toBe(200);
  const cutting = r.lines.find((l) => l.stage === "cutting")!;
  const line = r.lines.find((l) => l.name === "Line 2")!;
  const report = (stage: "cutting" | "sewing", lineId: string, good: number): Command => ({ type: "report", po: "A-100", draft: { stage, lineId, reportDate: "2026-12-21", good, reject: 0, rework: 0, downtimeMin: 0 } });
  expect((await run(ids.Badol, report("cutting", line.id, 900))).status).toBe(400);
  expect((await run(ids.Badol, report("cutting", cutting.id, 900))).status).toBe(200);
  expect((await run(ids.Badol, report("sewing", line.id, 400))).status).toBe(200);
});

describe("what the form refuses", () => {
  const refused = async (over: Partial<OrderForm>, message: RegExp) => expect((await run(ids.Salma, { type: "order_create", order: form(over) })).error).toMatch(message);
  test("figures that do not add up or cannot happen", async () => {
    await refused({ qty: 9000 }, /add up to 8,000 pieces, but the order is 9,000/);
    await refused({ exFactoryDate: "2027-02-12" }, /day off/);
    await refused({ exFactoryDate: "2026-12-01" }, /in the past/);
    await refused({ colours: [{ colour: "Blue", qty: 5000, perPiece: 1.5 }, { colour: "blue", qty: 3000, perPiece: 1.5 }] }, /listed twice/);
    await refused({ materials: [] }, /needs one main fabric/);
    await refused({ shipment: { ...form().shipment, cutoff: "2027-02-01" } }, /before the ex-factory date/);
    await refused({ stages: form().stages.map((s) => ({ ...s, daily: 1 })) }, /working days at 1 a day/);
    await refused({ buyerId: "nobody" }, /Choose a buyer/);
    await refused({ poNumber: "a/b" }, /letters, digits/);
    await refused({ exFactoryDate: "2027-02-31" }, /valid date/);
  });
  test("a repeated PO number, someone else's name on it, and the floor", async () => {
    await run(ids.Salma, { type: "order_create", order: form() });
    expect((await run(ids.Salma, { type: "order_create", order: form({ poNumber: "a-100" }) })).error).toMatch(/already exists/);
    await setup("manager", { kind: "person", id: null, name: "Rafiq", role: "merchandiser", factoryId: null });
    await refresh();
    expect((await run(ids.Rafiq, { type: "order_create", order: form({ poNumber: "A-101" }) })).error).toMatch(/only their own/);
    expect((await run(ids.Badol, { type: "order_create", order: form({ poNumber: "A-101" }) })).status).toBe(403);
  });
});

describe("editing", () => {
  const open = async () => {
    const r = await rowsOf("manager");
    return orderToForm(r, r.orders.find((o) => o.poNumber === "A-100")!);
  };
  const edit = (persona: string, was: OrderForm, over: Partial<OrderForm>) => run(persona, { type: "order_edit", po: "A-100", order: { ...was, ...over }, was });
  beforeEach(async () => void (await run(ids.Salma, { type: "order_create", order: form() })));

  test("a change is kept in the timeline with the form it replaced", async () => {
    const was = await open();
    expect((await edit(ids.Salma, was, { exFactoryDate: "2027-02-13", style: "Camp shirt" })).status).toBe(200);
    const last = (await rowsOf(ids.Salma)).events.at(-1)!;
    expect(last.summary).toBe("Order changed: style Work shirt → Camp shirt; ex-factory Wed 10 Feb → Sat 13 Feb");
    expect((last.data as { before: OrderForm }).before.style).toBe("Work shirt");
  });

  test("two people editing at once: the second is told, not silently overwritten", async () => {
    const was = await open();
    expect((await edit("manager", was, { style: "Camp shirt" })).status).toBe(200);
    expect((await edit(ids.Salma, was, { exFactoryDate: "2027-02-13" })).status).toBe(409);
    expect((await open()).style).toBe("Camp shirt");
  });

  test("a new fabric figure keeps the old one", async () => {
    const was = await open();
    await edit(ids.Salma, was, { colours: was.colours.map((c) => ({ ...c, perPiece: 1.6 })) });
    expect((await rowsOf(ids.Salma)).figures.map((f) => f.value)).toEqual([1.5, 1.5, 1.6, 1.6]);
  });

  test("recorded work cannot be edited away", async () => {
    const r = await rowsOf("manager");
    await run(ids.Badol, { type: "arrival", requirementId: r.materialRequirements[0].id, qty: 7500, note: "" });
    await run(ids.Badol, { type: "report", po: "A-100", draft: { stage: "cutting", lineId: r.lines.find((l) => l.stage === "cutting")!.id, reportDate: "2026-12-21", good: 4000, reject: 0, rework: 0, downtimeMin: 0 } });
    const was = await open();
    expect((await edit(ids.Salma, was, { qty: 3000, colours: [{ colour: "Blue", qty: 2000, perPiece: 1.5 }, { colour: "Grey", qty: 1000, perPiece: 1.5 }] })).error).toMatch(/4,000 pieces are already reported/);
    expect((await edit(ids.Salma, was, { qty: 5000, colours: was.colours.slice(0, 1), materials: was.materials.filter((m) => m.colour !== "Grey") })).error).toMatch(/cannot be removed/);
    await setup("manager", { kind: "factory", id: null, name: "Tongi Unit", sewingLines: 1 });
    await refresh();
    expect((await edit("manager", was, { factoryId: ids["Tongi Unit"] })).error).toMatch(/factory cannot change/);
  });
});

describe("the company's lists", () => {
  test("who may change what", async () => {
    expect((await setup(ids.Salma, { kind: "buyer", id: null, name: "Baltic" })).status).toBe(200);
    expect((await setup(ids.Salma, { kind: "factory", id: null, name: "Mine", sewingLines: 1 })).status).toBe(403);
    expect((await setup(ids.Badol, { kind: "buyer", id: null, name: "Other" })).status).toBe(403);
    expect((await setup("manager", { kind: "buyer", id: null, name: "nordic" })).error).toMatch(/already on the list/);
  });
  test("a name can be corrected; only unused entries can be removed", async () => {
    await run(ids.Salma, { type: "order_create", order: form() });
    expect((await setup("manager", { kind: "buyer", id: ids.Nordic, name: "Nordic AB" })).status).toBe(200);
    expect((await run("manager", { type: "remove", kind: "buyer", id: ids.Nordic })).error).toMatch(/in use/);
    expect((await run("manager", { type: "remove", kind: "person", id: ids.Salma })).error).toMatch(/in use/);
    expect((await run("manager", { type: "remove", kind: "person", id: "manager" })).error).toMatch(/in use/);
    await setup("manager", { kind: "factory", id: null, name: "Tongi Unit", sewingLines: 2 });
    await refresh();
    expect((await run("manager", { type: "remove", kind: "factory", id: ids["Tongi Unit"] })).status).toBe(200);
    expect((await rowsOf("manager")).lines).toHaveLength(6);
  });
});

test("every seeded order opens as a form and saves back", async () => {
  expect((await send("manager", "/demo/reset", CONFIRM)).status).toBe(200);
  const r = await rowsOf("manager");
  for (const o of r.orders.filter((x) => !r.departures.some((d) => d.orderId === x.id && d.final))) {
    const was = orderToForm(r, o);
    const result = await run("manager", { type: "order_edit", po: o.poNumber, was, order: { ...was, style: `${was.style} 2` } });
    expect([o.poNumber, result.error ?? "ok"]).toEqual([o.poNumber, "ok"]);
  }
});

describe("the company's own calendar and clock", () => {
  beforeEach(async () => void (await run(ids.Salma, { type: "order_create", order: form() })));
  const view = async (persona = ids.Salma) => (await (await send(persona, "/state")).json()) as { today: string; version: string; rows: Rows };

  test("own records use the real day in Dhaka, and open windows notice midnight", async () => {
    const before = await view();
    expect(before.today).toBe("2026-12-21");
    expect(before.rows.events.at(-1)!.occurredAt).toBe("2026-12-21T10:00:00+06:00");
    /* 18:30 UTC is already the 22nd in Dhaka. */
    now = Date.parse("2026-12-21T18:30:00Z");
    expect((await view()).today).toBe("2026-12-22");
    expect((await view()).version).not.toBe(before.version);
  });

  test("a holiday moves the projection and blocks a report on that day", async () => {
    const likely = async () => ((await (await send(ids.Salma, "/orders/A-100")).json()) as { projected: { likely: string } }).projected.likely;
    expect(await likely()).toBe("2027-02-10");
    const holiday = { kind: "holiday", id: null, name: "Factory closure", date: "2027-02-07" } as const;
    expect((await setup(ids.Salma, holiday)).status).toBe(403);
    expect((await setup("manager", holiday)).status).toBe(200);
    expect((await setup("manager", { ...holiday, name: "Again" })).error).toMatch(/already a holiday/);
    expect(await likely()).toBe("2027-02-11");
    const added = (await view("manager")).rows.holidays.find((h) => h.date === "2027-02-07")!;
    expect((await run("manager", { type: "remove", kind: "holiday", id: added.id! })).status).toBe(200);
    expect(await likely()).toBe("2027-02-10");
    expect((await view()).rows.holidays.map((h) => h.date)).toEqual(["2027-02-21", "2027-03-26", "2027-04-14", "2027-05-01", "2027-12-16"]);
  });
});
