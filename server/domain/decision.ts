/* Reading decisions back: which one stands, and whether it still holds. One that
   was carried out is history, so a later problem starts a fresh decision. */
import type { Causes } from "./causes.js";
import { assess, type Order } from "./health.js";
import { current } from "./history.js";
import { buildOptions, snapshot, type ConditionKind, type Snapshot } from "./options.js";
import type { Rows } from "./rows.js";

/** causes is why the order was late when the plan was decided. It is kept beside
    the inputs, since a later change of cause does not undo a decision. */
export type DecisionEffect = { inputs: Snapshot; causes?: Causes | null };
export type EmailEffect = { decisionId: string; opening: string };

export const decisionOf = (rows: Rows, orderId: string) => rows.actions.filter((a) => a.orderId === orderId && a.kind === "option" && (a.status === "pending_approval" || a.status === "approved")).at(-1) ?? null;
export const carriedOut = (rows: Rows, orderId: string) => rows.actions.filter((a) => a.orderId === orderId && a.kind === "option" && a.status === "executed").at(-1) ?? null;
export const emailOf = (rows: Rows, decisionId: string) => rows.actions.filter((a) => a.kind === "buyer_email" && (a.effect as EmailEffect).decisionId === decisionId).at(-1) ?? null;

export function inputsChanged(rows: Rows, order: Order, decision: Rows["actions"][number], today: string) {
  const health = assess(rows, order, today);
  const was = (decision.effect as Partial<DecisionEffect> | null)?.inputs;
  if (!was?.option) return true;
  const option = buildOptions(rows, order, health, today).options.find((o) => o.id === was.option);
  return !option || (option.status !== "available" && option.status !== "to_propose") || JSON.stringify(snapshot(rows, order, health, option)) !== JSON.stringify(was);
}

export function buyerAgreed(rows: Rows, orderId: string, kind: ConditionKind | null) {
  return !!kind && current(rows.conditions.filter((c) => c.orderId === orderId)).some((c) => c.kind === kind && c.state === "confirmed");
}
