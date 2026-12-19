/* Is what we have good enough to show someone? For each contributing delay, what
   is on record and what is not, while it can still be put right. It reads only
   records that exist and judges no one: whether any of it would satisfy a buyer
   or a contract is for people to decide. */
import { calendarOf } from "./calendar.js";
import type { Causes } from "./causes.js";
import { dayName, num } from "./format.js";
import type { Order } from "./health.js";
import { effectiveReports } from "./progress.js";
import type { Rows } from "./rows.js";

/** `check` is something only a person can look up, such as the order terms. */
export type Check = { state: "kept" | "missing" | "check"; text: string };
export type EvidenceFor = { key: string; title: string; checks: Check[] };

const dayOf = (at: string) => at.slice(0, 10);
const by = (rows: Rows, id: string | null | undefined) => rows.personas.find((p) => p.id === id)?.name ?? "someone";

/** The last thing approved for the buyer about this order: an early notice or the email on the plan. */
export const lastTold = (rows: Rows, orderId: string) =>
  rows.actions.filter((a) => a.orderId === orderId && (a.kind === "notice" || a.kind === "buyer_email") && a.status === "approved" && a.decidedAt).sort((a, b) => a.decidedAt!.localeCompare(b.decidedAt!)).at(-1) ?? null;

export function evidenceOf(rows: Rows, order: Order, causes: Pick<Causes, "causes">, today: string): EvidenceFor[] {
  const told = lastTold(rows, order.id);
  return causes.causes.map((cause) => {
    const checks: Check[] = [];
    if (cause.key === "floor") {
      const { addWorkingDays } = calendarOf(rows);
      const yesterday = addWorkingDays(today, -1);
      const reports = effectiveReports(rows.productionReports.filter((r) => r.orderId === order.id && r.stage === "sewing"));
      const last = reports.map((r) => r.reportDate).sort().at(-1);
      checks.push(last && last >= yesterday ? { state: "kept", text: `Sewing is reported up to ${dayName(last)}.` } : { state: "missing", text: last ? `No sewing report since ${dayName(last)}.` : "No sewing report at all." });
      const stopped = reports.filter((r) => (r.downtimeMin ?? 0) > 0);
      const unexplained = stopped.filter((r) => !r.note).length;
      checks.push(
        !stopped.length
          ? { state: "missing", text: "No stopped line or its reason is recorded, so why the floor is behind is not on record." }
          : unexplained ? { state: "missing", text: `${num(unexplained)} ${unexplained === 1 ? "stop has" : "stops have"} no reason recorded.` } : { state: "kept", text: "Every stopped line has its reason." },
      );
      return { key: cause.key, title: cause.title, checks };
    }

    const changes = cause.facts.flatMap((f) => rows.materialEvents.find((e) => e.id === f.evidence.id) ?? []);
    for (const change of changes) {
      const requirement = rows.materialRequirements.find((m) => m.id === change.requirementId);
      const name = `${requirement?.item ?? "Material"}${requirement?.colour ? ` (${requirement.colour})` : ""}`;
      let first = change;
      for (let old = rows.materialEvents.find((e) => e.id === first.supersedesId); old; old = rows.materialEvents.find((e) => e.id === first.supersedesId)) first = old;
      checks.push(
        dayOf(first.recordedAt) <= first.date
          ? { state: "kept", text: `${name}: the first date, ${dayName(first.date)}, was recorded on ${dayName(dayOf(first.recordedAt))} by ${by(rows, first.actorId)}.` }
          : { state: "missing", text: `${name}: the first date was recorded only after it had passed.` },
        dayOf(change.recordedAt) <= first.date
          ? { state: "kept", text: `The change was recorded on ${dayName(dayOf(change.recordedAt))}, before that date passed.` }
          : { state: "missing", text: `The change was recorded on ${dayName(dayOf(change.recordedAt))}, after that date had passed.` },
        (change.sourceType === "message" || change.sourceType === "email") && change.note
          ? { state: "kept", text: "The supplier's own words are saved." }
          : { state: "missing", text: "Nothing in the supplier's own words. Ask them to confirm it in writing." },
      );
    }
    const changed = changes.map((c) => c.recordedAt).sort().at(-1) ?? "";
    checks.push(told && told.decidedAt! >= changed ? { state: "kept", text: `The buyer's text was approved on ${dayName(dayOf(told.decidedAt!))}. Meridian cannot tell that it was sent.` } : { state: "missing", text: "The buyer has not been told." });
    if (cause.side === "buyer") checks.push({ state: "check", text: "Find the buyer's written choice of this supplier, and what the order terms say about it. Neither is kept here." });
    return { key: cause.key, title: cause.title, checks };
  });
}

/** Telling the buyer early. Dates and our own delays, no cost and no request. */
export function noticeText({ order, buyer, sender, causes }: { order: Pick<Order, "poNumber" | "style">; buyer: string; sender: string; causes: Causes }) {
  const days = `${causes.days} working ${causes.days === 1 ? "day" : "days"}`;
  return [
    `Subject: ${order.poNumber} · ${order.style} · early notice of a possible delay`,
    "",
    `Dear ${buyer} team,`,
    "",
    "We want you to know this early, while there is time to act on it.",
    "",
    "What is on our records:",
    ...causes.causes.flatMap((c) => c.facts.map((f) => `- ${c.key === "floor" ? "Our own work" : c.title}: ${f.text}`)),
    "",
    `Estimated effect: the order would be ready on ${dayName(causes.likely)}, ${days} after the agreed ${dayName(causes.agreed)}. The booked cut-off of ${dayName(causes.cutoff)} ${causes.missesVessel ? "would be missed" : "can still be made"}.`,
    "",
    "These are estimates and may change. We are comparing the ways forward and will write again with a proposal. This is for your information only.",
    "",
    "Regards,",
    sender,
  ].join("\n");
}
