/* The prototype's database: the seed rows in the browser, with the same rules
   the API will apply. Each function here becomes one API call later. Writes are
   append-only, scoped by persona, and move the frozen clock two minutes. Other
   windows pick the change up through the storage event. */
import { useSyncExternalStore } from "react";
import { buildSeed } from "../../server/db/scenario.js";
import { DEMO_TODAY, MINUTES_PER_ACTION, START_MINUTES, instant } from "../../server/domain/clock.js";
import { dayName, num } from "../../server/domain/format.js";
import { assess } from "../../server/domain/health.js";
import { current } from "../../server/domain/history.js";
import { CONDITION_LABELS, LEGAL_MAX_HOURS, OPTION_TITLES, buildOptions, packableByCutoff, snapshot, type ConditionKind, type OptionId, type Snapshot } from "../../server/domain/options.js";
import { can, type Permission, type Persona } from "../../server/domain/permissions.js";
import { checkReport, type ReportDraft } from "../../server/domain/report.js";
import type { Rows } from "../../server/domain/rows.js";
import type { CONDITION_STATES, FIGURE_NAMES } from "../../shared/enums.js";

export type State = { rows: Rows; minutes: number; seq: number };
export type Result = { ok: true } | { ok: false; error: string };
export const TODAY = DEMO_TODAY;

const KEY = "meridian-demo-v1";
const fresh = (): State => ({ rows: buildSeed(), minutes: START_MINUTES, seq: 0 });
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as State) : fresh();
  } catch {
    return fresh();
  }
}

let state = load();
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the demo still works in this window */
  }
  listeners.forEach((f) => f());
};
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  state = load();
  listeners.forEach((f) => f());
});
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const reset = () => set(fresh());

type Ctx = { rows: Rows; order: Rows["orders"][number]; at: string; id: () => string; log: (type: string, summary: string, sourceType: string, sourceId: string) => void };

/** Checks permission, applies the change to a copy, and keeps it only if nothing objects. */
function write(persona: Persona, action: Permission, orderId: string, change: (ctx: Ctx) => string | void): Result {
  const next = structuredClone(state);
  const order = next.rows.orders.find((o) => o.id === orderId);
  if (!order || !can(persona, action, order)) return { ok: false, error: "Your role cannot do this on this order." };
  next.minutes += MINUTES_PER_ACTION;
  const at = instant(DEMO_TODAY, next.minutes);
  const id = () => `new-${++next.seq}`;
  const log: Ctx["log"] = (type, summary, sourceType, sourceId) => next.rows.events.push({ id: id(), orderId, type, summary, sourceType, sourceId, actorId: persona.id, occurredAt: at });
  const error = change({ rows: next.rows, order, at, id, log });
  if (error) return { ok: false, error };
  set(next);
  return { ok: true };
}

const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);
const orderOfRequirement = (requirementId: string) => state.rows.materialRequirements.find((r) => r.id === requirementId)!.orderId;
const materialName = (rows: Rows, requirementId: string) => {
  const r = rows.materialRequirements.find((x) => x.id === requirementId)!;
  return { r, name: `${r.colour ? `${r.colour.toLowerCase()} ` : ""}${r.item.toLowerCase()}` };
};
const whole = (n: number) => Number.isInteger(n) && n > 0;

export function saveReport(persona: Persona, orderId: string, draft: ReportDraft, reasons: { unusual?: string; correction?: string }) {
  return write(persona, "report", orderId, ({ rows, order, at, id, log }) => {
    const { errors, warnings, duplicate } = checkReport(rows, order, draft, DEMO_TODAY);
    if (errors.length) return errors[0];
    if (warnings.length && !reasons.unusual?.trim()) return "Give a reason for the unusual figure.";
    if (duplicate && !reasons.correction?.trim()) return "A report already exists. Say why you are correcting it.";
    const rowId = id();
    rows.productionReports.push({
      id: rowId, orderId, ...draft, reportedBy: persona.id, reportedAt: at,
      unusualReason: warnings.length ? reasons.unusual : null,
      correctsId: duplicate?.id ?? null, correctionReason: duplicate ? reasons.correction : null,
    });
    const line = rows.lines.find((l) => l.id === draft.lineId)?.name ?? draft.lineId;
    log("production_report", duplicate ? `Corrected ${line}, ${dayName(draft.reportDate)}: ${num(duplicate.good)} → ${num(draft.good)} (${reasons.correction})` : `${titleCase(draft.stage)}: ${num(draft.good)} good on ${line}`, "production_report", rowId);
  });
}

export type Promise_ = { qty: number; date: string; via: string; note: string };
export function recordPromise(persona: Persona, requirementId: string, p: Promise_, replaces: string | null) {
  return write(persona, "promise", orderOfRequirement(requirementId), ({ rows, at, id, log }) => {
    if (!whole(p.qty)) return "Enter a quantity above zero.";
    if (!p.date || p.date < DEMO_TODAY) return "Enter an arrival date from today onwards.";
    const { r, name } = materialName(rows, requirementId);
    const supplier = rows.suppliers.find((s) => s.id === r.supplierId)!.name;
    const old = rows.materialEvents.find((e) => e.id === replaces);
    const rowId = id();
    rows.materialEvents.push({ id: rowId, requirementId, kind: "commitment", qty: p.qty, date: p.date, state: "confirmed", sourceType: p.via, note: p.note || null, actorId: persona.id, recordedAt: at, supersedesId: replaces });
    log("supplier_promise", `${supplier} ${old ? `moved ${name} from ${dayName(old.date)} to ${dayName(p.date)}` : `promised ${num(p.qty)} ${r.unit} of ${name} for ${dayName(p.date)}`} (${p.via})`, "material_event", rowId);
  });
}

export function recordArrival(persona: Persona, requirementId: string, qty: number, outstanding: number, note: string) {
  return write(persona, "arrival", orderOfRequirement(requirementId), ({ rows, at, id, log }) => {
    if (!whole(qty)) return "Enter a quantity above zero.";
    if (qty > Math.ceil(outstanding * 1.05)) return `Only ${num(Math.ceil(outstanding))} is outstanding.`;
    const { r, name } = materialName(rows, requirementId);
    const rowId = id();
    rows.materialEvents.push({ id: rowId, requirementId, kind: "receipt", qty, date: DEMO_TODAY, state: "confirmed", sourceType: "store", note: note || null, actorId: persona.id, recordedAt: at });
    log("fabric_arrival", `${num(qty)} ${r.unit} of ${name} received into store`, "material_event", rowId);
  });
}

export function setFigure(persona: Persona, orderId: string, name: (typeof FIGURE_NAMES)[number], value: number, colour = "") {
  return write(persona, "rates", orderId, ({ rows, at, id, log }) => {
    if (!(value > 0)) return "Enter a number above zero.";
    if (name === "max_hours" && value > LEGAL_MAX_HOURS) return `The working day cannot be set above ${LEGAL_MAX_HOURS} hours.`;
    const old = current(rows.figures.filter((f) => f.orderId === orderId)).find((f) => f.name === name && (f.colour ?? "") === colour);
    const rowId = id();
    rows.figures.push({ id: rowId, orderId, name, colour, value, enteredBy: persona.id, enteredAt: at, supersedesId: old?.id ?? null });
    log("rate", `${titleCase(name.split("_").join(" "))}${colour && ` (${colour})`} ${old ? `changed from ${old.value} to` : "entered as"} ${value}`, "figure", rowId);
  });
}

export function setCondition(persona: Persona, orderId: string, kind: ConditionKind, value: (typeof CONDITION_STATES)[number]) {
  return write(persona, "conditions", orderId, ({ rows, at, id, log }) => {
    const old = current(rows.conditions.filter((c) => c.orderId === orderId)).find((c) => c.kind === kind);
    const rowId = id();
    rows.conditions.push({ id: rowId, orderId, kind, state: value, recordedBy: persona.id, recordedAt: at, supersedesId: old?.id ?? null });
    log("condition", `${CONDITION_LABELS[kind]}: ${value.replace("_", " ")}`, "condition", rowId);
  });
}

export function confirmReady(persona: Persona, orderId: string, quantities: Record<string, number>) {
  return write(persona, "confirm_ready", orderId, ({ rows, order, at, id, log }) => {
    const health = assess(rows, order, DEMO_TODAY);
    for (const [colour, qty] of Object.entries(quantities)) {
      if (!Number.isInteger(qty) || qty < 0) return `Enter a whole number for ${colour}.`;
      const most = health.materials.find((m) => m.colour === colour)?.canMake ?? 0;
      if (qty > most) return `${colour}: the fabric in hand is estimated to make at most ${num(most)}.`;
    }
    const total = Object.values(quantities).reduce((a, b) => a + b, 0);
    const limit = packableByCutoff(rows, order, health, DEMO_TODAY);
    if (total > limit) return `Packing can reach at most ${num(limit)} by the cut-off.`;
    const live = current(rows.dispatchConfirmations.filter((c) => c.orderId === orderId));
    for (const [colour, qty] of Object.entries(quantities)) rows.dispatchConfirmations.push({ id: id(), orderId, colour, qty, confirmedBy: persona.id, confirmedAt: at, supersedesId: live.find((c) => c.colour === colour)?.id ?? null });
    log("ready_quantity", `Floor confirmed ${num(total)} pieces can be ready by the cut-off`, "dispatch", orderId);
  });
}

export type DecisionEffect = { inputs: Snapshot };
export const decisionOf = (rows: Rows, orderId: string) => rows.actions.filter((a) => a.orderId === orderId && a.kind === "option" && a.status !== "rejected").at(-1) ?? null;
export const emailOf = (rows: Rows, decisionId: string) => rows.actions.filter((a) => a.kind === "buyer_email" && a.riskId === decisionId).at(-1) ?? null;

export function inputsChanged(rows: Rows, order: Rows["orders"][number], decision: Rows["actions"][number]) {
  const health = assess(rows, order, DEMO_TODAY);
  const was = (decision.effect as DecisionEffect).inputs;
  const option = buildOptions(rows, order, health, DEMO_TODAY).options.find((o) => o.id === was.option);
  return !option || JSON.stringify(snapshot(rows, order, health, option)) !== JSON.stringify(was);
}

/** A merchandiser suggests; a manager approves. */
export function chooseOption(persona: Persona, orderId: string, optionId: OptionId) {
  const action = persona.role === "manager" ? "decide" : "suggest";
  return write(persona, action, orderId, ({ rows, order, at, id, log }) => {
    const health = assess(rows, order, DEMO_TODAY);
    const option = buildOptions(rows, order, health, DEMO_TODAY).options.find((o) => o.id === optionId);
    if (!option || (option.status !== "available" && option.status !== "to_propose")) return "This option cannot be chosen yet.";
    rows.actions.forEach((a) => {
      if (a.orderId === orderId && a.kind === "option") a.status = "rejected";
    });
    const rowId = id();
    const decided = action === "decide";
    rows.actions.push({
      id: rowId, orderId, kind: "option", title: OPTION_TITLES[optionId], body: option.status === "to_propose" ? "to_propose" : "",
      effect: { inputs: snapshot(rows, order, health, option) }, status: decided ? "approved" : "pending_approval", requiredRole: "manager",
      createdBy: persona.id, decidedBy: decided ? persona.id : null, decidedAt: decided ? at : null,
    });
    log("decision", `${OPTION_TITLES[optionId]} ${decided ? "approved" : "suggested to the manager"}`, "action", rowId);
  });
}

export function approveEmail(persona: Persona, orderId: string, body: string) {
  return write(persona, "approve_email", orderId, ({ rows, order, at, id, log }) => {
    const decision = decisionOf(rows, orderId);
    if (decision?.status !== "approved") return "The manager has not approved an option yet.";
    if (inputsChanged(rows, order, decision)) return "The inputs changed since approval. Ask the manager to review.";
    const rowId = id();
    rows.actions.push({ id: rowId, orderId, riskId: decision.id, kind: "buyer_email", title: "Buyer email", body, status: "approved", requiredRole: "merchandiser", createdBy: persona.id, decidedBy: persona.id, decidedAt: at });
    log("email", "Buyer email approved. It is sent from the merchandiser's own mail client.", "action", rowId);
  });
}
