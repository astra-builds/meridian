/* Reading decisions back: which one stands, and whether it still holds. */
import { assess, type Order } from "./health.js";
import { current } from "./history.js";
import { buildOptions, snapshot, type OptionId, type Snapshot } from "./options.js";
import type { Rows } from "./rows.js";

export type DecisionEffect = { inputs: Snapshot };
export type EmailEffect = { decisionId: string; opening: string };

export const decisionOf = (rows: Rows, orderId: string) => rows.actions.filter((a) => a.orderId === orderId && a.kind === "option" && a.status !== "rejected").at(-1) ?? null;
export const emailOf = (rows: Rows, decisionId: string) => rows.actions.filter((a) => a.kind === "buyer_email" && (a.effect as EmailEffect).decisionId === decisionId).at(-1) ?? null;

export function inputsChanged(rows: Rows, order: Order, decision: Rows["actions"][number], today: string) {
  const health = assess(rows, order, today);
  const was = (decision.effect as DecisionEffect).inputs;
  const option = buildOptions(rows, order, health, today).options.find((o) => o.id === was.option);
  return !option || JSON.stringify(snapshot(rows, order, health, option)) !== JSON.stringify(was);
}

export function buyerAgreed(rows: Rows, orderId: string, option: OptionId) {
  const kind = option === "split" ? "buyer_agrees_split" : "buyer_agrees_later";
  return current(rows.conditions.filter((c) => c.orderId === orderId)).some((c) => c.kind === kind && c.state === "confirmed");
}
