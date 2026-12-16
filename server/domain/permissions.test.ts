import { expect, test } from "vitest";
import { ALLOWED, can, type Permission, type Persona } from "./permissions.js";

const order = { merchandiserId: "nadia", factoryId: "dhk3" };
const people: Record<string, Persona> = {
  manager: { id: "manager", name: "Farid", role: "manager", factoryId: null },
  nadia: { id: "nadia", name: "Nadia", role: "merchandiser", factoryId: null },
  jahid: { id: "jahid", name: "Jahid", role: "operator", factoryId: "dhk3" },
};
const who = (action: Permission) => Object.values(people).filter((p) => can(p, action, order)).map((p) => p.id);

test("each row of the permission table", () => {
  expect(Object.fromEntries((Object.keys(ALLOWED) as Permission[]).map((a) => [a, who(a)]))).toEqual({
    report: ["jahid"],
    arrival: ["jahid"],
    confirm_ready: ["jahid"],
    promise: ["nadia"],
    conditions: ["nadia"],
    rates: ["manager", "nadia"],
    see_money: ["manager", "nadia"],
    suggest: ["nadia"],
    decide: ["manager"],
    approve_email: ["nadia"],
    approvals: ["nadia"],
    cost_request: ["manager", "nadia"],
    cost_reply: ["nadia"],
    settle: ["nadia"],
    ship: ["nadia"],
    edit_orders: ["manager", "nadia"],
    manage_partners: ["manager", "nadia"],
    manage_company: ["manager"],
  });
});

test("scope applies before the role", () => {
  expect(can({ ...people.nadia, id: "rafi" }, "promise", order)).toBe(false);
  expect(can({ ...people.jahid, factoryId: "ctg2" }, "report", order)).toBe(false);
});
