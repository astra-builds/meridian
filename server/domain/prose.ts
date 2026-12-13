/* Limits on any text a model (or a person) may add around the computed facts.
   A word filter is not complete: the figures and commitments written by code
   stay the authority, and a person reads the text before approving. */
const DIGITS = /[\p{Nd}$€£৳%]/u;
const RANKING = /\b(cheap(er|est)?|lowest|highest|fastest|slowest|earliest|latest|best|worst|better|worse|optimal|recommend\w*|should choose)\b/i;
const COMMITMENT = /\b(guarantee\w*|promis\w*|discount\w*|refund\w*|compensat\w*|penalt\w*|free of charge|our (cost|expense)|will (arrive|ship|be delivered))\b/i;

export function proseProblem(text: string, use: "explanation" | "email"): string | null {
  if (!text.trim()) return "The text is empty.";
  if (text.length > 700) return "The text is too long.";
  if (DIGITS.test(text)) return "The text contains a figure.";
  if (RANKING.test(text)) return "The text ranks or recommends.";
  if (use === "email" && COMMITMENT.test(text)) return "The text makes a commitment.";
  return null;
}
