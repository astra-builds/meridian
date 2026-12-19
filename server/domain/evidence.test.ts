import { describe, expect, test } from "vitest";
import { buildSeed } from "../db/scenario.js";
import { causesOf } from "./causes.js";
import { DEMO_TODAY } from "./clock.js";
import { evidenceOf, noticeText } from "./evidence.js";
import type { Rows } from "./rows.js";

type Event = Rows["materialEvents"][number];
const after = (change: Partial<Event> = {}, more: Partial<Rows> = {}): Rows => {
  const rows = { ...buildSeed(), ...more };
  return { ...rows, materialEvents: [...rows.materialEvents, { id: "p1", requirementId: "mat-po-2048-olive", kind: "commitment", qty: 4000, date: "2026-12-28", state: "confirmed", sourceType: "message", note: "Sir, next Monday.", actorId: "nadia", recordedAt: "2026-12-21T09:45:00+06:00", supersedesId: "mat-po-2048-olive-eta", ...change }] };
};
const of = (rows: Rows) => {
  const order = rows.orders.find((o) => o.id === "po-2048")!;
  const causes = causesOf(rows, order, DEMO_TODAY)!;
  return { order, causes, found: evidenceOf(rows, order, causes, DEMO_TODAY) };
};
const states = (rows: Rows, key: string) => of(rows).found.find((e) => e.key === key)!.checks.map((c) => c.state);

describe("what is on record for a supplier's delay", () => {
  test("dates kept on the day and the supplier's words; the buyer not told and the terms to look up", () => {
    expect(states(after(), "buyer:alba")).toEqual(["kept", "kept", "kept", "missing", "check"]);
    expect(of(after()).found[0].checks[0].text).toBe("Shell fabric · twill (Olive): the first date, Tue 22 Dec, was recorded on Wed 9 Dec by Nadia.");
  });
  test("a phone call is not the supplier's own words, even with our note of it", () => {
    expect(states(after({ sourceType: "phone", note: "He said Monday" }), "buyer:alba")[2]).toBe("missing");
    expect(states(after({ note: null }), "buyer:alba")[2]).toBe("missing");
  });
  test("a change written down after the date had passed is weaker, and says so", () => {
    expect(states(after({ recordedAt: "2026-12-23T09:00:00+06:00" }), "buyer:alba")[1]).toBe("missing");
  });
  test("telling the buyer counts only if it came after the change", () => {
    const notice = (decidedAt: string) => ({ actions: [{ id: "n", orderId: "po-2048", kind: "notice", title: "", body: "x", effect: {}, status: "approved" as const, requiredRole: "merchandiser" as const, createdBy: "nadia", decidedBy: "nadia", decidedAt }] as Rows["actions"] });
    expect(states(after({}, notice("2026-12-21T10:00:00+06:00")), "buyer:alba")[3]).toBe("kept");
    expect(states(after({}, notice("2026-12-20T10:00:00+06:00")), "buyer:alba")[3]).toBe("missing");
  });
  test("a supplier we chose has no buyer's choice to look up", () => {
    const rows = after();
    const ours = { ...rows, materialRequirements: rows.materialRequirements.map((m) => ({ ...m, chosenBy: "factory" as const })) };
    expect(states(ours, "factory:alba")).not.toContain("check");
  });
});

test("our own floor is held to the same standard", () => {
  const rows = after();
  expect(states(rows, "floor")).toEqual(["kept", "missing"]);
  const explained = (note: string | null) => ({ ...rows, productionReports: rows.productionReports.map((r) => (r.orderId === "po-2048" && r.lineId === "dhk3-L7" ? { ...r, downtimeMin: 60, note } : r)) });
  expect(states(explained("Machine breakdown"), "floor")[1]).toBe("kept");
  expect(states(explained(null), "floor")[1]).toBe("missing");
});

test("the early notice gives dates and our own delay, and no cost, request or blame", () => {
  const { order, causes } = of(after());
  const text = noticeText({ order, buyer: "Northgate Apparel", sender: "Nadia", causes });
  for (const part of ["Alba Fabrics changed its date: Shell fabric · twill (Olive) moved from Tue 22 Dec to Mon 28 Dec.", "Our own work: Sewing has made 12,960 of 15,000", "ready on Sat 2 Jan, 6 working days after the agreed Sat 26 Dec", "cut-off of Tue 29 Dec would be missed", "for your information only"]) expect(text).toContain(part);
  expect(text).not.toMatch(/\$|caused|liable|fault|proof|you chose/i);
});
