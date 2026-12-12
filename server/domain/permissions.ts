import type { Role } from "../../shared/enums.js";

export type Persona = { id: string; name: string; role: Role; buyerId: string | null; factoryId: string | null };

/** Which orders a persona may see (invariant 7). */
export function canSeeOrder(p: Persona, order: { merchandiserId: string; factoryId: string; buyerId: string }) {
  switch (p.role) {
    case "manager":
      return true;
    case "merchandiser":
      return order.merchandiserId === p.id;
    case "operator":
      return order.factoryId === p.factoryId;
    case "buyer":
      return order.buyerId === p.buyerId;
  }
}
