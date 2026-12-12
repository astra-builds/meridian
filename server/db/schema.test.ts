import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Db, migrateDb, openDb } from "./client.js";
import { buyers, factories, figures, lines, orders, personas, productionReports } from "./schema.js";

const dir = mkdtempSync(join(tmpdir(), "meridian-"));
let db: Db;

beforeAll(async () => {
  db = openDb(`file:${join(dir, "test.db")}`);
  await migrateDb(db);
  await db.insert(buyers).values({ id: "b", name: "Buyer" });
  await db.insert(factories).values({ id: "f", name: "Factory" });
  await db.insert(lines).values({ id: "l7", factoryId: "f", name: "Line 7" });
  await db.insert(personas).values({ id: "p", name: "Operator", role: "operator", factoryId: "f" });
  await db.insert(orders).values({ id: "o", poNumber: "PO-1", buyerId: "b", merchandiserId: "p", factoryId: "f", style: "Jacket", qty: 100, exFactoryDate: "2026-12-26", shipCutoff: "2026-12-29" });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const report = (id: string, good: number, correctsId?: string) =>
  db.insert(productionReports).values({ id, orderId: "o", stage: "sewing", lineId: "l7", reportDate: "2026-12-21", good, reportedBy: "p", reportedAt: "2026-12-21T10:00:00+06:00", correctsId });

test("a second original for the same order, stage, line and date is refused", async () => {
  await report("r1", 18500);
  await expect(report("r2", 18500)).rejects.toThrow();
});

test("a correction is a new row and the original stays", async () => {
  await report("r3", 1850, "r1");
  expect(await db.select().from(productionReports)).toHaveLength(2);
});

test("a row can only be corrected once, so corrections form a single chain", async () => {
  await expect(report("r4", 1800, "r1")).rejects.toThrow();
  await report("r5", 1800, "r3");
});

test("an entered figure is never overwritten: one original, then a single chain of changes", async () => {
  const figure = (id: string, value: number, supersedesId?: string) =>
    db.insert(figures).values({ id, orderId: "o", name: "air_rate_per_kg", value, enteredBy: "p", enteredAt: "2026-12-21T10:00:00+06:00", supersedesId });
  await figure("f1", 4.5);
  await expect(figure("f2", 6)).rejects.toThrow();
  await figure("f3", 6, "f1");
  await expect(figure("f4", 7, "f1")).rejects.toThrow();
  expect(await db.select().from(figures)).toHaveLength(2);
});
