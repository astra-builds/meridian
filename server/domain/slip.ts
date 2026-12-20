/* Reading a supplier's delivery slip into an arrival. The model copies words off
   the photo; code turns them into a figure. It cannot compare those words with
   the photo, so the person does. Whatever is unsure is left blank. */
import { num } from "./format.js";

export type SlipFacts = { item: string; unit: string; outstanding: number };
export type SlipClaim = { challanNo: string | null; lines: { words: string; qtyWords: string; unitWords: string }[] };
export type SlipRead = { qty: number | null; challanNo: string | null; lines: { words: string; qty: number }[]; asRead: string[]; problems: string[] };

/* \b does not work beside Bangla letters, so a unit ends where no letter follows. */
const unit = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${pattern})(?![\\p{L}\\p{M}])`, "u");
const UNITS: Record<string, RegExp> = {
  m: unit("m|mtr|mtrs|meter|meters|metre|metres|মিটার|মিঃ|মি"),
  yd: unit("yd|yds|yard|yards|গজ"),
  pcs: unit("pc|pcs|piece|pieces|পিস|টি"),
  kg: unit("kg|kgs|কেজি"),
};

/** Bangla digits become ordinary ones. */
export const plainDigits = (text: string) => text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - "০".charCodeAt(0)));

export function checkSlip(claim: SlipClaim, facts: SlipFacts): SlipRead {
  const read: SlipRead = { qty: null, challanNo: null, lines: [], asRead: [], problems: [] };
  /* Kept with the arrival, since the photo is not. It is what the model returned, not proof of what is printed. */
  read.asRead = claim.lines.map((l) => [l.words, l.qtyWords, l.unitWords].filter(Boolean).join(" ").trim());
  read.challanNo = claim.challanNo ? plainDigits(claim.challanNo).trim().slice(0, 40) || null : null;
  if (!claim.lines.length) {
    read.problems.push(`No line for ${facts.item} was found on the slip.`);
    return read;
  }

  const wanted = facts.unit.toLowerCase();
  let unreadable = false;
  for (const line of claim.lines) {
    const written = plainDigits(line.qtyWords).toLowerCase();
    /* Models sometimes put the unit beside the figure, so both are searched. */
    const beside = `${written} ${plainDigits(line.unitWords).toLowerCase()}`;
    const other = Object.keys(UNITS).find((key) => key !== wanted && UNITS[key].test(beside));
    const figures = written.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
    const qty = figures.length === 1 ? Number(figures[0].replaceAll(",", "")) : NaN;
    let problem: string | null = null;
    if (other) problem = `The slip is in ${other} and this material is in ${facts.unit}. Type the quantity in ${facts.unit}.`;
    else if (UNITS[wanted] && !UNITS[wanted].test(beside)) problem = `No unit was read beside “${line.qtyWords}”.`;
    else if (!Number.isInteger(qty) || qty <= 0) problem = `“${line.qtyWords}” is not one whole number.`;
    if (problem) {
      unreadable = true;
      if (!read.problems.includes(problem)) read.problems.push(problem);
    } else read.lines.push({ words: line.words, qty });
  }
  /* A part of the delivery is worse than nothing. */
  if (unreadable) return read;

  const total = read.lines.reduce((sum, l) => sum + l.qty, 0);
  if (read.lines.length > 2 && read.lines.some((l) => l.qty * 2 === total)) {
    read.problems.push("One line equals the others added up, so it may be a total. Type the quantity.");
    return read;
  }
  read.qty = total;
  if (total > facts.outstanding) read.problems.push(`This is more than the ${num(Math.ceil(facts.outstanding))} ${facts.unit} outstanding.`);
  return read;
}
