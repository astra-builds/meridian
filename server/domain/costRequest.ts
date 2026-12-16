/* Asking the buyer to share the freight a delay on their side caused. Code
   writes all of it from the records kept with the decision. It is the one text
   for a buyer that names a cost: the added freight and the amount asked for.
   Rates, FOB and margins are not inputs, so they cannot appear. It sets out
   evidence for a conversation and claims nothing about the contract. */
import type { Rows } from "./rows.js";
import { buyerLostVessel, type Approval, type Causes } from "./causes.js";
import type { DecisionEffect } from "./decision.js";
import { dayName, num } from "./format.js";
import type { Order } from "./health.js";

export type CostRequestEffect = { decisionId: string; amount: number };
export type CostReplyEffect = { requestId: string; amount: number };
type Action = Rows["actions"][number];

/** The plan a request can rest on: the latest one approved or carried out. */
export const costBasis = (rows: Rows, orderId: string) =>
  rows.actions.filter((a) => a.orderId === orderId && a.kind === "option" && (a.status === "approved" || a.status === "executed")).at(-1) ?? null;
/** The request standing for that plan, and the buyer's answer to it. */
export function costRequestOf(rows: Rows, decisionId: string) {
  const request = rows.actions.filter((a) => a.kind === "cost_request" && a.status !== "rejected" && (a.effect as CostRequestEffect).decisionId === decisionId).at(-1) ?? null;
  const reply = request && (rows.actions.find((a) => a.kind === "cost_reply" && (a.effect as CostReplyEffect).requestId === request.id) ?? null);
  return { request, reply };
}

/** The most that can be asked, or null when there is nothing fair to ask for. */
export function mostToAsk(decision: Action | null): number | null {
  const effect = decision?.effect as DecisionEffect | null | undefined;
  const cost = effect?.inputs.addedCost;
  return effect && buyerLostVessel(effect.causes) && cost ? Math.floor(cost) : null;
}

export function costRequestText({ order, buyer, sender, inputs, causes, approvals, amount }: {
  order: Pick<Order, "poNumber" | "style">;
  buyer: string;
  sender: string;
  inputs: Pick<DecisionEffect["inputs"], "departures" | "addedCost" | "option">;
  causes: Causes;
  approvals: Approval[];
  amount: number;
}) {
  const days = (n: number) => `${n} working ${n === 1 ? "day" : "days"}`;
  const won = (n: number) => (n > 0 ? `This accounts for ${days(n)}.` : "On its own this does not move the finish date.");
  const side = (s: "buyer" | "factory") => causes.causes.filter((c) => c.side === s).flatMap((c) => [`${c.title}:`, ...c.facts.map((f) => `- ${f.text} ${f.source}.`), won(c.days)]);
  const late = approvals.filter((a) => a.lateDays > 0);
  const ours = side("factory");
  const { likely, makesVessel } = causes.withoutBuyer!;
  return [
    `Subject: ${order.poNumber} · ${order.style} · request to share the added ${inputs.option === "overtime" ? "overtime cost" : "freight"}`,
    "",
    `Dear ${buyer} team,`,
    "",
    "We are asking you to share an added cost on this order. Below is what our records show, on your side and on ours.",
    "",
    "On your side, from a supplier you chose:",
    ...side("buyer"),
    ...(late.length ? ["", "Your approvals (no days are counted for these):", ...late.map((a) => `- ${a.item}: sent ${dayName(a.sentOn)}, answer due ${dayName(a.answerDue)}, ${a.answeredOn ? `answered ${dayName(a.answeredOn)}` : "not answered yet"}.`)] : []),
    "",
    "On our side:",
    ...(ours.length ? ours : ["- No delay of ours is recorded."]),
    "",
    "What it changed (estimated):",
    `- Finish date now: ${dayName(causes.likely)}, ${days(causes.days)} after the agreed ${dayName(causes.agreed)}. The booked cut-off of ${dayName(causes.cutoff)} is missed.`,
    `- With the first fabric and material dates kept: ${dayName(likely)}${makesVessel ? ", in time for the cut-off" : ""}.`,
    "",
    "The plan:",
    ...inputs.departures.map((d) => `- ${num(d.qty)} pieces · ${d.how.startsWith("Air") ? "by air" : "by sea"} · departing ${dayName(d.date)} (estimated)`),
    `- Added cost against the whole order by sea: $${num(Math.round(inputs.addedCost!))}`,
    "",
    `We ask you to cover $${num(amount)} of this. Please tell us what you can agree to. We are glad to go through the dates with you.`,
    "",
    "Regards,",
    sender,
  ].join("\n");
}
