/* Reading a supplier's note into a promise. A model may point at the words;
   code checks that they are in the note, works out the date or quantity they
   name, and leaves the field blank if the model read it differently. Without a model, only plain dates and quantities are
   read. Whatever is unsure is left blank for the person to type. */
import { addDays } from "./calendar.js";
import { dayName, num } from "./format.js";

export type NoteFacts = { note: string; today: string; unit: string; outstanding: number };
export type NoteRead = { qty: number | null; qtyWords: string | null; date: string | null; dateWords: string | null; problems: string[] };
export type NoteClaim = { qty: number | null; qtyWords: string | null; date: string | null; dateWords: string | null };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH}\\b`, "g");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`, "g");
/* Day before month, as dates are written in Bangladesh. */
const SLASHED = /\b(\d{1,2})[/.](\d{1,2})(?:[/.]\d{2,4})?\b/g;
const REST = /\b(rest|balance|remaining|remainder)\b/i;
const UNITS: Record<string, string> = { m: "m|mtr|mtrs|meter|meters|metre|metres", yd: "yd|yds|yard|yards", pcs: "pc|pcs|piece|pieces", kg: "kg|kgs" };

const flat = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
/** The model is never sent money. */
export const withoutMoney = (note: string) => note.replace(/(?:[$৳€£]|\b(?:usd|bdt|tk\.?)\s?)\s?\d+(?:[,.]\d+)*|\b\d+(?:[,.]\d+)*\s?(?:usd|bdt|taka|tk)\b/gi, "[amount]");

/** Days and months written out in a piece of text. */
function writtenDates(text: string) {
  const t = flat(text);
  return [
    ...[...t.matchAll(DAY_MONTH)].map((m) => ({ day: Number(m[1]), month: MONTHS.indexOf(m[2]) + 1 })),
    ...[...t.matchAll(MONTH_DAY)].map((m) => ({ day: Number(m[2]), month: MONTHS.indexOf(m[1]) + 1 })),
    ...[...t.matchAll(SLASHED)].map((m) => ({ day: Number(m[1]), month: Number(m[2]) })),
  ].filter((d) => d.day >= 1 && d.day <= 31 && d.month >= 1 && d.month <= 12);
}
const amounts = (text: string) => [...flat(text).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/g)].map((m) => Math.round(Number(m[1].replaceAll(",", "")) * (m[2] ? 1000 : 1)));

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const realDate = (date: string) => /^20\d\d-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);

const DAYS = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|rs|rsday|nesday|urday)?\b/g;
const ORDINAL = /\b(\d{1,2})(?:st|nd|rd|th)\b/g;
/** The first day from `from` that fits, within a year. */
const firstDay = (from: string, fits: (date: string) => boolean) => {
  for (let i = 0; i <= 366; i++) if (fits(addDays(from, i))) return addDays(from, i);
  return null;
};

/** The day these words name, worked out here and never by the model. A weekday
    is the first one after today. Null when they name none, or more than one. */
export function dayNamed(words: string, today: string): string | null {
  const t = flat(words);
  const written = writtenDates(t);
  const ordinals = [...t.matchAll(ORDINAL)].map((m) => Number(m[1]));
  const weekdays = [...t.matchAll(DAYS)].map((m) => WEEKDAYS.indexOf(m[1]));
  const relative = /day after tomorrow/.test(t) ? 2 : /\btomorrow\b/.test(t) ? 1 : /\btoday\b/.test(t) ? 0 : null;
  const one = (found: (string | null)[]) => (new Set(found).size === 1 ? found[0] : null);
  const day = (date: string) => Number(date.slice(8));
  const date = written.length
    ? one(written.map((d) => firstDay(today, (x) => day(x) === d.day && Number(x.slice(5, 7)) === d.month)))
    : ordinals.length
      ? one(ordinals.map((n) => firstDay(today, (x) => day(x) === n)))
      : relative !== null
        ? addDays(today, relative)
        : one(weekdays.map((w) => firstDay(addDays(today, 1), (x) => weekdayOf(x) === w)));
  /* "Tuesday 28 December" has to be a Tuesday. */
  return date && weekdays.every((w) => w === weekdayOf(date)) && (relative === null || date === addDays(today, relative)) ? date : null;
}

/** Quantities written with this unit, each with its words. */
function quantitiesIn(note: string, unit: string) {
  const pattern = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k)?\\s*(?:${UNITS[unit.toLowerCase()] ?? unit.toLowerCase().replace(/[^a-z]/g, "")})\\b`, "g");
  return new Map([...flat(note).matchAll(pattern)].map((m) => [Math.round(Number(m[1].replaceAll(",", "")) * (m[2] ? 1000 : 1)), m[0]]));
}
/* "2,500 m on Thursday and the balance later": which part has which date is for the person to say. */
const IN_PARTS = "The note seems to name more than one delivery. Type the quantity and date of the one you are recording.";
const inParts = ({ note, unit, outstanding }: NoteFacts) => REST.test(note) && [...quantitiesIn(note, unit).keys()].some((qty) => qty !== Math.ceil(outstanding));

/** Keeps only what the note bears out. */
export function checkRead(claim: NoteClaim, facts: NoteFacts): NoteRead {
  const { note, today, outstanding } = facts;
  const read: NoteRead = { qty: null, qtyWords: null, date: null, dateWords: null, problems: [] };
  if (inParts(facts)) return { ...read, problems: [IN_PARTS] };
  const inNote = (words: string | null): words is string => !!words && flat(note).includes(flat(words));

  if (claim.date && inNote(claim.dateWords)) {
    const named = dayNamed(claim.dateWords, today);
    if (!named) read.problems.push(`“${claim.dateWords}” does not name one day. Type the date.`);
    else if (named !== claim.date) read.problems.push(`“${claim.dateWords}” comes to ${dayName(named)} here, but the model read ${realDate(claim.date) ? dayName(claim.date) : "something else"}. Type the date.`);
    else [read.date, read.dateWords] = [named, claim.dateWords];
  } else if (claim.date) read.problems.push("The date could not be found in the note.");

  if (inNote(claim.qtyWords)) {
    const written = amounts(claim.qtyWords);
    /* "The balance" is worked out here, never by the model. */
    const qty = !written.length && REST.test(claim.qtyWords) ? Math.ceil(outstanding) : claim.qty;
    /* The figure has to be in the words, unless the words say "the rest". */
    if (qty && Number.isInteger(qty) && qty > 0 && (written.length ? written.includes(qty) : REST.test(claim.qtyWords))) [read.qty, read.qtyWords] = [qty, claim.qtyWords];
    else read.problems.push(`The quantity does not agree with “${claim.qtyWords}”.`);
  } else if (claim.qty) read.problems.push("The quantity could not be found in the note.");
  return read;
}

/** Without a model: one plainly written date and quantity, or nothing. */
export function plainRead(facts: NoteFacts): NoteRead {
  const { note, today, unit, outstanding } = facts;
  const read: NoteRead = { qty: null, qtyWords: null, date: null, dateWords: null, problems: [] };
  if (inParts(facts)) return { ...read, problems: [IN_PARTS] };

  const year = Number(today.slice(0, 4));
  const dates = new Set(
    writtenDates(note).flatMap(({ day, month }) => {
      const on = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const date = on(year) < today ? on(year + 1) : on(year);
      return realDate(date) && date <= addDays(today, 300) ? [date] : [];
    }),
  );
  if (dates.size === 1) [read.date] = dates;
  else read.problems.push(dates.size ? "The note names more than one date." : "No plain date was found. Type it.");

  const found = quantitiesIn(note, unit);
  if (found.size === 1) [[read.qty, read.qtyWords]] = found;
  else if (!found.size && REST.test(note)) [read.qty, read.qtyWords] = [Math.ceil(outstanding), REST.exec(note)![0]];
  else read.problems.push(found.size ? `The note names more than one quantity in ${unit}.` : `No quantity in ${unit} was found. ${num(Math.ceil(outstanding))} is outstanding.`);
  return read;
}
