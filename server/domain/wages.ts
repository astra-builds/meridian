/* Puts a sum of money beside something people know. Not a claim about pay. */
export const MINIMUM_WAGE = { bdt: 17_000, usd: 136, source: "Garment minimum wage recommended by the wage board in November 2026, Tk 17,000 (US$136) a month. Human Rights Watch, 13 December 2026." };
export const inWages = (usd: number) => Math.round(usd / MINIMUM_WAGE.usd);
