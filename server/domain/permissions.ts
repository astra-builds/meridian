import type { Role } from "../../shared/enums.js";

export type Persona = { id: string; name: string; role: Role; factoryId: string | null };

/** Which orders a persona may see (invariant 7). */
export function canSeeOrder(p: Persona, order: { merchandiserId: string; factoryId: string }) {
  switch (p.role) {
    case "manager":
      return true;
    case "merchandiser":
      return order.merchandiserId === p.id;
    case "operator":
      return order.factoryId === p.factoryId;
  }
}

/* The permission table in docs/PLAN.md, one row per action. */
export const ALLOWED = {
  report: ["operator"],
  arrival: ["operator"],
  confirm_ready: ["operator"],
  promise: ["merchandiser"],
  conditions: ["merchandiser"],
  rates: ["manager", "merchandiser"],
  see_money: ["manager", "merchandiser"],
  suggest: ["merchandiser"],
  decide: ["manager"],
  approve_email: ["merchandiser"],
  approvals: ["merchandiser"],
  cost_request: ["manager", "merchandiser"],
  cost_reply: ["merchandiser"],
  settle: ["merchandiser"],
  ship: ["merchandiser"],
  edit_orders: ["manager", "merchandiser"],
  manage_partners: ["manager", "merchandiser"],
  manage_company: ["manager"],
} satisfies Record<string, Role[]>;
export type Permission = keyof typeof ALLOWED;

/** Whether a role may ever do this, before any order is involved. */
export const may = (p: Persona, action: Permission) => (ALLOWED[action] as Role[]).includes(p.role);
export const can = (p: Persona, action: Permission, order: Parameters<typeof canSeeOrder>[1]) => may(p, action) && canSeeOrder(p, order);
