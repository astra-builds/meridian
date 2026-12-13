/* Trade-off text for each option, used when no model is connected and as the
   fallback once one is. No digits and no ranking words: labels and figures
   above the text are the authority. */
import type { OptionId } from "./options.js";

const TEXT: Record<OptionId, string> = {
  overtime: "Keeps the whole order on the booked vessel. It relies on the sewing lines working longer days and on the material being there to work on.",
  air: "Takes the vessel date out of the problem. Every piece pays air freight, including the pieces that could have gone by sea in time.",
  split: "Keeps the booked vessel for what can be ready and flies only the rest. It depends on the letter of credit, the packing assortment and the buyer.",
  next_vessel: "Adds no freight of its own. The buyer and the letter of credit have to accept a later date, and the buyer may ask for a discount.",
};
/** moved: the pieces already fly, and only the flight date changes. */
export const explainOption = (id: OptionId, moved = false) => (moved ? "Keeps the plan already agreed and moves only the flight. No freight is added, but the buyer has to accept a later arrival for those pieces." : TEXT[id]);
