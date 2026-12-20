import { expect, test } from "vitest";
import { checkRead, dayNamed, plainRead, withoutMoney, type NoteClaim } from "./note.js";

/* Monday 21 December 2026. */
const facts = (note: string) => ({ note, today: "2026-12-21", unit: "m", outstanding: 4000 });
const claim = (over: Partial<NoteClaim>): NoteClaim => ({ qty: null, qtyWords: null, date: null, dateWords: null, ...over });
const note = "Sir, sorry. The remaining olive will reach your store next Monday, not this Tuesday.";

test("a model's reading is kept when the words bear it out, and the balance is worked out in code", () => {
  const read = checkRead(claim({ qty: 999, qtyWords: "the remaining olive", date: "2026-12-28", dateWords: "next Monday" }), facts(note));
  expect(read).toEqual({ qty: 4000, qtyWords: "the remaining olive", date: "2026-12-28", dateWords: "next Monday", problems: [] });
});

test("invented words, a wrong weekday, a past date and a changed figure are all left blank", () => {
  const bad = (over: Partial<NoteClaim>, text = note) => checkRead(claim(over), facts(text));
  expect(bad({ date: "2026-12-28", dateWords: "by the 28th" }).date).toBeNull();
  expect(bad({ date: "2026-12-29", dateWords: "next Monday" }).date).toBeNull();
  expect(bad({ date: "2026-12-14", dateWords: "next Monday" }).date).toBeNull();
  expect(bad({ date: "2026-12-30", dateWords: "soon" }, "We send soon").date).toBeNull();
  expect(bad({ date: "2026-12-30", dateWords: "28 Dec" }, "On 28 Dec").date).toBeNull();
  expect(bad({ qty: 4500, qtyWords: "4,000 m" }, "Sending 4,000 m").qty).toBeNull();
});

test("without a model, plain dates and quantities are read and nothing is guessed", () => {
  expect(plainRead(facts("4,000 m will arrive on 28 Dec."))).toMatchObject({ qty: 4000, date: "2026-12-28", problems: [] });
  expect(plainRead(facts("Balance by 5/1"))).toMatchObject({ qty: 4000, date: "2027-01-05" });
  expect(plainRead(facts("2,000 m on 28 Dec and 2,000 m on 4 Jan"))).toMatchObject({ date: null });
  expect(plainRead(facts(note))).toMatchObject({ qty: 4000, date: null });
});

test("money is taken out before a note leaves the factory", () => {
  expect(withoutMoney("4,000 m at $2.10, total BDT 9,000 or 500 taka, on 28 Dec")).toBe("4,000 m at [amount], total [amount] or [amount], on 28 Dec");
});

test("the day is worked out from the words, and a model that names another is not believed", () => {
  const on = (words: string) => dayNamed(words, "2026-12-21");
  expect(["next Monday", "Tuesday", "on thurs", "tomorrow", "the 28th", "28 Dec", "Monday 28 December", "5/1", "15 Dec"].map(on)).toEqual(["2026-12-28", "2026-12-22", "2026-12-24", "2026-12-22", "2026-12-28", "2026-12-28", "2026-12-28", "2027-01-05", "2027-12-15"]);
  expect(["soon", "Monday or Tuesday", "Tuesday 28 Dec", "28 Dec or 4 Jan", "31 Feb"].map(on)).toEqual([null, null, null, null, null]);
  /* A Monday, but not the next one: this used to pass. */
  const late = checkRead(claim({ date: "2027-01-04", dateWords: "next Monday" }), facts(note));
  expect([late.date, late.problems]).toEqual([null, ["“next Monday” comes to Mon 28 Dec here, but the model read Mon 4 Jan. Type the date."]]);
});

test("“the balance” is not taken for everything outstanding when the note names another quantity", () => {
  const claim = { qty: null, qtyWords: "balance", date: "2026-12-24", dateWords: "24 December" };
  const read = (note: string) => checkRead(claim, { note, today: "2026-12-21", unit: "m", outstanding: 4000 });
  const part = read("Will send 2,500 m on 24 December and balance later.");
  expect(part).toMatchObject({ qty: null, qtyWords: null, date: null, dateWords: null });
  expect(part.problems.join(" ")).toContain("more than one delivery");
  expect(plainRead(facts("We sent 2,500 m. The balance comes on 28 Dec."))).toMatchObject({ qty: null, date: null });
  /* Saying the same figure twice is no conflict, and neither is a note with no other figure. */
  expect(read("The balance, 4,000 m, comes on 24 December.")).toMatchObject({ qty: 4000, date: "2026-12-24" });
  expect(read("The balance comes on 24 December.")).toMatchObject({ qty: 4000, date: "2026-12-24" });
});
