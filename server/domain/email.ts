/* The buyer email. Code writes every quantity, date and commitment; only the
   opening and context are left for a model, with this template as fallback.
   Costs, rates and FOB are not inputs here, so they cannot appear. */
import { dayName, num } from "./format.js";
import type { Order } from "./health.js";

export type EmailInput = {
  order: Pick<Order, "poNumber" | "style" | "exFactoryDate">;
  buyer: string;
  sender: string;
  /** The plan waits for the buyer's agreement. */
  needsBuyer: boolean;
  departures: { qty: number; how: string; date: string }[];
  late?: { days: number; since: string; sailing: boolean } | null;
  buyerAgreed: boolean;
  /** The model slot. Falls back to the template. */
  opening?: string | null;
};

export const templateOpening = (buyer: string, style: string) =>
  `Dear ${buyer} team,\n\nI am writing about your ${style.toLowerCase()} order. The original shipment plan is under pressure, and this is how we intend to handle it.`;

export function draftEmail({ order, buyer, sender, needsBuyer, departures, late, buyerAgreed, opening }: EmailInput) {
  const request = needsBuyer && !buyerAgreed;
  return {
    kind: request ? ("request" as const) : ("notice" as const),
    subject: `${order.poNumber} · ${order.style} · ${request ? "proposed shipment plan, your agreement needed" : "shipment plan"}`,
    opening: opening ?? templateOpening(buyer, order.style),
    facts: [
      `Agreed ex-factory date: ${dayName(order.exFactoryDate)}`,
      ...(late ? [`This is later than agreed: ${late.sailing ? "the next vessel sails" : "the last pieces leave"} ${late.days} working ${late.days === 1 ? "day" : "days"} after ${late.sailing ? `the booked sailing of ${dayName(late.since)}` : dayName(late.since)} (estimated)`] : []),
      ...departures.map((d) => `${num(d.qty)} pieces · ${d.how.startsWith("Air") ? "by air" : "by sea"} · departing ${dayName(d.date)} (estimated)`),
    ],
    commitment: request
      ? "This is a proposal. Nothing changes until you agree, so please reply with your approval or your preferred alternative."
      : buyerAgreed && needsBuyer
        ? "This confirms the plan you agreed to."
        : "This is the plan approved by our factory management. We will tell you at once if any of these dates change.",
    closing: `Regards,\n${sender}`,
  };
}
export type Email = ReturnType<typeof draftEmail>;
export const emailText = (e: Email) => [`Subject: ${e.subject}`, "", e.opening, "", ...e.facts.map((f) => `- ${f}`), "", e.commitment, "", e.closing].join("\n");
