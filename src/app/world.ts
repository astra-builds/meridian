/* What the signed-in persona can see, with every order assessed. */
import { createContext, useContext } from "react";
import type { Order as PanelOrder, Status, Stages } from "../data";
import { dayName } from "../../server/domain/format.js";
import { assess, type Health } from "../../server/domain/health.js";
import { buildOptions, type Options } from "../../server/domain/options.js";
import { DEMO_TODAY } from "../../server/domain/clock.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";
import type { Command } from "../../shared/commands.js";

export const TODAY = DEMO_TODAY;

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

/* The server has already scoped the rows to this persona. */
export function assessAll(rows: Rows): Item[] {
  return rows.orders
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
  stages: [0, 1, 2, 3].map((i) => health.stages[i]?.pct ?? 0) as Stages,
  status,
  why: health.risks[0]?.reasons[0]?.text ?? "On plan.",
});

export type World = {
  state: { rows: Rows; /** The company's own records, not the sample. */ own: boolean };
  persona: Persona;
  items: Item[];
  /** "09:41" on the frozen demo clock. */
  time: string;
  /** Sends a write, reloads, shows the outcome and resolves to whether it was saved. */
  run: (command: Command, message: string) => Promise<boolean>;
  /** A write is on its way: forms wait. */
  busy: boolean;
  /** Shows a failure that did not come from a write. */
  warn: (text: string) => void;
};
export const WorldContext = createContext<World | null>(null);
export const useWorld = () => useContext(WorldContext)!;
export const nameOf = (rows: Rows, personaId: string | null | undefined) => rows.personas.find((p) => p.id === personaId)?.name ?? "Store";
/** "21 Dec, 09:43" from an instant. */
export const stamp = (at: string) => `${dayName(at.slice(0, 10)).replace(/^\w+ /, "")}, ${at.slice(11, 16)}`;
