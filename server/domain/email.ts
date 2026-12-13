/* The buyer email. Code writes every quantity, date and commitment; only the
   opening and context are left for a model, with this template as fallback.
   Costs, rates and FOB are not inputs here, so they cannot appear. */
import { dayName, num } from "./format.js";
import type { Order } from "./health.js";
import type { OptionId } from "./options.js";

export type EmailInput = {
  order: Pick<Order, "poNumber" | "style" | "exFactoryDate">;
  buyer: string;
  sender: string;
  option: OptionId;
  departures: { qty: number; how: string; date: string }[];
  buyerAgreed: boolean;
};

export function draftEmail({ order, buyer, sender, option, departures, buyerAgreed }: EmailInput) {
  const needsBuyer = option === "split" || option === "next_vessel";
  const request = needsBuyer && !buyerAgreed;
  return {
    kind: request ? ("request" as const) : ("notice" as const),
    subject: `${order.poNumber} · ${order.style} · ${request ? "proposed shipment plan, your agreement needed" : "shipment plan"}`,
    /* Model slot. No digits are allowed in it. */
    opening: `Dear ${buyer} team,\n\nI am writing about your ${order.style.toLowerCase()} order. The original shipment plan is under pressure, and this is how we intend to handle it.`,
    facts: [
      `Agreed ex-factory date: ${dayName(order.exFactoryDate)}`,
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
