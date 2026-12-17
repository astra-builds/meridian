/* What the signed-in persona can see, with every order assessed. */
import type { AiMode } from "../../shared/commands.js";
import { createContext, useContext } from "react";
import type { Order as PanelOrder, Status, Stages } from "../data";
import { dayName } from "../../server/domain/format.js";
import { assess, type Health } from "../../server/domain/health.js";
import { buildOptions, type Options } from "../../server/domain/options.js";
import type { Calendar } from "../../server/domain/calendar.js";
import type { Persona } from "../../server/domain/permissions.js";
import type { Rows } from "../../server/domain/rows.js";
import type { Command } from "../../shared/commands.js";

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
export function assessAll(rows: Rows, today: string): Item[] {
  return rows.orders
    .map((order) => {
      const health = assess(rows, order, today);
      return {
        order,
        po: order.poNumber,
        buyer: rows.buyers.find((b) => b.id === order.buyerId)!.name,
        factory: rows.factories.find((f) => f.id === order.factoryId)!.name,
        status: STATUS_OF[health.severity],
        health,
        options: buildOptions(rows, order, health, today),
      };
    })
    .sort((a, b) => RANK[a.status] - RANK[b.status] || b.health.slipDays - a.health.slipDays || a.order.exFactoryDate.localeCompare(b.order.exFactoryDate));
}

/* The shape the shared panels draw. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const panelOrder = ({ order, buyer, factory, status, health }: Item): PanelOrder => ({
  left: daysBetween(health.input.today, order.exFactoryDate),
  shipped: health.closed,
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
  state: { rows: Rows; /** The company's own records, not the sample. */ own: boolean; ai: { mode: AiMode; /** A model that reads photos is set. */ slips: boolean } };
  persona: Persona;
  /** Orders still in hand. */
  items: Item[];
  /** Orders that have shipped and are closed. */
  shipped: Item[];
  /** How many more were shipped long ago and are not loaded. */
  older: number;
  /** The real day for own records; the sample's frozen one otherwise. */
  today: string;
  calendar: Calendar;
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
