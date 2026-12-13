/* What the signed-in persona can see, with every order assessed. */
import { createContext, useContext } from "react";
import type { Order as PanelOrder, Status, Stages } from "../data";
import { dayName } from "../../server/domain/format.js";
import { assess, type Health } from "../../server/domain/health.js";
import { buildOptions, type Options } from "../../server/domain/options.js";
import { canSeeOrder, type Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";
import { TODAY, type Result, type State } from "./store";

export const STATUS_OF: Record<Health["severity"], Status> = { at_risk: "risk", watch: "warn", on_track: "ok" };
const RANK: Record<Status, number> = { risk: 0, warn: 1, ok: 2 };

export type Item = {
  order: Rows["orders"][number];
  po: string;
  buyer: string;
  factory: string;
  status: Status;
  health: Health;
  options: Options;
};

export function assessAll(rows: Rows, persona: Persona): Item[] {
  return rows.orders
    .filter((o) => canSeeOrder(persona, o))
    .map((order) => {
      const health = assess(rows, order, TODAY);
      return {
        order,
        po: order.poNumber,
        buyer: rows.buyers.find((b) => b.id === order.buyerId)!.name,
        factory: rows.factories.find((f) => f.id === order.factoryId)!.name,
        status: STATUS_OF[health.severity],
        health,
        options: buildOptions(rows, order, health, TODAY),
      };
    })
    .sort((a, b) => RANK[a.status] - RANK[b.status] || b.health.slipDays - a.health.slipDays || a.order.exFactoryDate.localeCompare(b.order.exFactoryDate));
}

/* The shape the shared panels draw. */
export const panelOrder = ({ order, buyer, factory, status, health }: Item): PanelOrder => ({
  id: order.poNumber,
  buyer,
  style: order.style,
  qty: order.qty,
  factory,
  exf: dayName(order.exFactoryDate),
  proj: health.slipDays ? dayName(health.projected.likely!) : undefined,
  slip: health.slipDays || undefined,
  stages: health.stages.map((s) => s.pct) as Stages,
  status,
  why: health.risks[0]?.reasons[0]?.text ?? "On plan.",
  story: order.poNumber === "PO-2048",
});

export type World = {
  state: State;
  persona: Persona;
  items: Item[];
  /** "09:41" on the frozen demo clock. */
  time: string;
  /** Shows the outcome of a write and returns whether it was saved. */
  done: (result: Result, message: string) => boolean;
};
export const WorldContext = createContext<World | null>(null);
export const useWorld = () => useContext(WorldContext)!;
export const nameOf = (rows: Rows, personaId: string | null | undefined) => rows.personas.find((p) => p.id === personaId)?.name ?? "Store";
/** "21 Dec, 09:43" from an instant. */
export const stamp = (at: string) => `${dayName(at.slice(0, 10)).replace(/^\w+ /, "")}, ${at.slice(11, 16)}`;
