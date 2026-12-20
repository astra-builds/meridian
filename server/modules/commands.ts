/* One function decides every write. It reads the records, checks the persona
   and the rules, and returns the rows to add. It never writes itself, so the
   transaction lives in one place (repo.ts). Records are only ever added; what is
   updated in place is an order's plan, a name on a list, and a replaced decision. */
import type { Command } from "../../shared/commands.js";
import { dayName, num } from "../domain/format.js";
import { decisionOf, buyerAgreed, inputsChanged, type DecisionEffect } from "../domain/decision.js";
import { approvalsOf, causesOf } from "../domain/causes.js";
import { noticeText } from "../domain/evidence.js";
import { costBasis, costRequestOf, costRequestText, mostToAsk } from "../domain/costRequest.js";
import { calendarOf } from "../domain/calendar.js";
import { draftEmail, emailText, templateOpening } from "../domain/email.js";
import { assess, materialsOf } from "../domain/health.js";
import { current } from "../domain/history.js";
import { CONDITION_LABELS, LEGAL_MAX_HOURS, buildOptions, inputsOf, packableByCutoff, snapshot } from "../domain/options.js";
import { can, canSeeOrder, type Permission, type Persona } from "../domain/permissions.js";
import { proseProblem } from "../domain/prose.js";
import { checkReport } from "../domain/report.js";
import type { Rows } from "../domain/rows.js";
import { shippingOf } from "../domain/shipping.js";
import { settle, ship, undoShip } from "./fulfil.js";
import { saveOrder } from "./orderEntry.js";
import { fail, type Change, type Context, type Outcome } from "./outcome.js";
import { removeSetup, saveSetup } from "./setup.js";

const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);

export function execute(rows: Rows, persona: Persona, command: Command, context: Context): Outcome {
  const { today, at, newId } = context;
  if (command.type === "order_create" || command.type === "order_edit") return saveOrder(rows, persona, command, context);
  if (command.type === "setup") return saveSetup(rows, persona, command, context);
  if (command.type === "remove") return removeSetup(rows, persona, command, context);

  const orderId = "po" in command
    ? rows.orders.find((o) => o.poNumber === command.po)?.id
    : rows.materialRequirements.find((r) => r.id === command.requirementId)?.orderId;
  const order = rows.orders.find((o) => o.id === orderId);
  /* Out of scope and missing look the same. */
  if (!order || !canSeeOrder(persona, order)) return fail("Order not found.", 404);

  const permission: Permission = {
    report: "report", promise: "promise", arrival: "arrival", correct_arrival: "arrival", reject: "decide", figure: "rates", condition: "conditions", ready: "confirm_ready",
    decision: persona.role === "manager" ? "decide" : "suggest", email: "approve_email", settle: "settle", approval: "approvals", notice: "approve_email", cost_request: "cost_request", cost_reply: "cost_reply", ship: "ship", undo_ship: "ship",
  }[command.type] as Permission;
  if (!can(persona, permission, order)) return fail("Your role cannot do this on this order.", 403);

  /* The cost is often discussed after the goods have left. */
  const afterwards = ["undo_ship", "cost_request", "cost_reply"].includes(command.type);
  if (!afterwards && shippingOf(rows, order).closed) return fail("This order has shipped and is closed.", 409);

  const change: Change = { insert: {}, rejectActions: [] };
  const event = (type: string, summary: string, sourceType: string, sourceId: string) => {
    change.insert.events = [{ id: newId(), orderId: order.id, type, summary, sourceType, sourceId, actorId: persona.id, occurredAt: at }];
  };
  const done = (): Outcome => ({ ok: true, change });
  const materialName = (colour: string | null | undefined, item: string) => `${colour ? `${colour.toLowerCase()} ` : ""}${item.toLowerCase()}`;

  switch (command.type) {
    case "settle":
      return settle(rows, persona, order, command, context);
    case "ship":
      return ship(rows, persona, order, command, context);
    case "undo_ship":
      return undoShip(rows, persona, order, command, context);
    case "report": {
      const { draft } = command;
      const line = rows.lines.find((l) => l.id === draft.lineId && l.factoryId === order.factoryId);
      if (line?.stage !== draft.stage) return fail("That line does not work on this stage.");
      const { errors, warnings, duplicate } = checkReport(rows, order, draft, today);
      if (errors.length) return fail(errors[0]);
      if (warnings.length && !command.unusual?.trim()) return fail("Give a reason for the unusual figure.");
      if (duplicate && !command.correction?.trim()) return fail("A report already exists. Say why you are correcting it.", 409);
      const id = newId();
      change.insert.productionReports = [{
        id, orderId: order.id, ...draft, reportedBy: persona.id, reportedAt: at,
        note: draft.downtimeMin ? (command.stopped ?? null) : null,
        unusualReason: warnings.length ? command.unusual : null,
        correctsId: duplicate?.id ?? null, correctionReason: duplicate ? command.correction : null,
      }];
      event("production_report", duplicate ? `Corrected ${line.name}, ${dayName(draft.reportDate)}: ${num(duplicate.good)} → ${num(draft.good)} (${command.correction})` : `${titleCase(draft.stage)}: ${num(draft.good)} good on ${line.name}`, "production_report", id);
      return done();
    }
    case "promise":
    case "arrival": {
      const m = materialsOf(rows, order).find((x) => x.id === command.requirementId)!;
      if (m.outstanding <= 0) return fail("This material is already fully received.");
      const name = materialName(m.colour, m.item);
      const id = newId();
      if (command.type === "arrival") {
        if (command.qty > Math.ceil(m.outstanding * 1.05)) return fail(`Only ${num(Math.ceil(m.outstanding))} is outstanding.`);
        change.insert.materialEvents = [{ id, requirementId: m.id, kind: "receipt", qty: command.qty, date: today, state: "confirmed", sourceType: "store", note: command.note || null, actorId: persona.id, recordedAt: at }];
        event("fabric_arrival", `${num(command.qty)} ${m.unit} of ${name} received into store`, "material_event", id);
        return done();
      }
      if (command.date < today) return fail("Enter an arrival date from today onwards.");
      const old = m.promises.find((p) => p.id === command.replaces);
      if (command.replaces && !old) return fail("That promise was already changed. Reload and try again.", 409);
      const supplier = rows.suppliers.find((s) => s.id === m.supplierId)!.name;
      change.insert.materialEvents = [{ id, requirementId: m.id, kind: "commitment", qty: command.qty, date: command.date, state: "confirmed", sourceType: command.via, note: command.note || null, actorId: persona.id, recordedAt: at, supersedesId: old?.id ?? null }];
      event("supplier_promise", `${supplier} ${old ? `moved ${name} from ${dayName(old.date)} to ${dayName(command.date)}` : `promised ${num(command.qty)} ${m.unit} of ${name} for ${dayName(command.date)}`} (${command.via.replace("_", " ")})`, "material_event", id);
      return done();
    }
    case "correct_arrival": {
      const m = materialsOf(rows, order).find((x) => x.id === command.requirementId)!;
      const old = current(m.events).find((e) => e.id === command.eventId && e.kind === "receipt");
      if (!old) return fail("That arrival was already corrected. Reload and try again.", 409);
      if (!command.reason.trim()) return fail("Say why you are correcting it.");
      if (command.qty === old.qty) return fail("That is the quantity already recorded.");
      const most = Math.ceil((m.outstanding + old.qty) * 1.05);
      if (command.qty > most) return fail(`At most ${num(most)} can have arrived.`);
      const id = newId();
      change.insert.materialEvents = [{ id, requirementId: m.id, kind: "receipt", qty: command.qty, date: old.date, state: "confirmed", sourceType: "store", note: command.reason, actorId: persona.id, recordedAt: at, supersedesId: old.id }];
      event("fabric_arrival", `Corrected an arrival of ${materialName(m.colour, m.item)}: ${num(old.qty)} → ${num(command.qty)} ${m.unit} (${command.reason})`, "material_event", id);
      return done();
    }
    case "reject": {
      const standing = decisionOf(rows, order.id);
      if (standing?.status !== "pending_approval") return fail("There is no suggestion waiting.");
      if (!command.reason.trim()) return fail("Say why you are rejecting it.");
      change.rejectActions = [standing.id!];
      event("decision", `${standing.title} rejected: ${command.reason}`, "action", standing.id!);
      return done();
    }
    case "figure": {
      const { name, colour, value } = command;
      const { figure, colours } = inputsOf(rows, order);
      if (name === "fabric_per_piece" ? !colours.some((c) => c.colour === colour) : colour !== "") return fail("That figure does not apply to this order.");
      if (name === "max_hours" && value > LEGAL_MAX_HOURS) return fail(`The working day cannot be set above ${LEGAL_MAX_HOURS} hours.`);
      if (name === "max_hours" && value < (figure("regular_hours")?.value ?? 0)) return fail("The most hours cannot be below the regular hours.");
      if (name === "regular_hours" && value > (figure("max_hours")?.value ?? LEGAL_MAX_HOURS)) return fail("Regular hours cannot be above the most hours.");
      if (name === "air_rate_per_kg" && value < (figure("sea_rate_per_kg")?.value ?? 0)) return fail("Air freight rate cannot be below sea freight rate.");
      if (name === "sea_rate_per_kg" && figure("air_rate_per_kg") && value > figure("air_rate_per_kg")!.value) return fail("Sea freight rate cannot be above air freight rate.");
      const old = figure(name, colour);
      const id = newId();
      change.insert.figures = [{ id, orderId: order.id, name, colour, value, enteredBy: persona.id, enteredAt: at, supersedesId: old?.id ?? null }];
      event("rate", `${titleCase(name.split("_").join(" "))}${colour && ` (${colour})`} ${old ? `changed from ${old.value} to` : "entered as"} ${value}`, "figure", id);
      return done();
    }
    case "condition": {
      const old = inputsOf(rows, order).conditions.find((c) => c.kind === command.kind);
      const id = newId();
      change.insert.conditions = [{ id, orderId: order.id, kind: command.kind, state: command.state, recordedBy: persona.id, recordedAt: at, supersedesId: old?.id ?? null }];
      event("condition", `${CONDITION_LABELS[command.kind]}: ${command.state.replace("_", " ")}`, "condition", id);
      return done();
    }
    case "ready": {
      const health = assess(rows, order, today);
      const { colours } = inputsOf(rows, order);
      const names = colours.map((c) => c.colour);
      const given = Object.keys(command.quantities);
      const expected = new Set(names);
      if (!names.length || given.length !== expected.size || given.some((k) => !expected.has(k))) return fail("Enter a quantity for every colour.");
      for (const [colour, qty] of Object.entries(command.quantities)) {
        const most = health.materials.find((m) => m.colour === colour && m.canMake !== null)?.canMake ?? 0;
        if (qty > most) return fail(`${colour}: the fabric in hand is estimated to make at most ${num(most)}.`);
      }
      const total = Object.values(command.quantities).reduce((a, b) => a + b, 0);
      const limit = packableByCutoff(rows, order, health, today);
      if (total > limit) return fail(`Packing can reach at most ${num(limit)} by the cut-off.`);
      const live = current(rows.dispatchConfirmations.filter((c) => c.orderId === order.id));
      change.insert.dispatchConfirmations = Object.entries(command.quantities).map(([colour, qty]) => ({ id: newId(), orderId: order.id, colour, qty, confirmedBy: persona.id, confirmedAt: at, supersedesId: live.find((c) => c.colour === colour)?.id ?? null }));
      event("ready_quantity", `Floor confirmed ${num(total)} pieces can be ready by the cut-off`, "dispatch", order.id);
      return done();
    }
    case "decision": {
      const health = assess(rows, order, today);
      const option = buildOptions(rows, order, health, today).options.find((o) => o.id === command.option);
      if (!option || (option.status !== "available" && option.status !== "to_propose")) return fail("This option cannot be chosen yet.");
      const decided = persona.role === "manager";
      const standing = decisionOf(rows, order.id);
      if (!decided && standing?.status === "approved" && !inputsChanged(rows, order, standing, today)) return fail("The manager has already approved an option.", 409);
      change.rejectActions = rows.actions.filter((a) => a.orderId === order.id && a.kind === "option" && (a.status === "pending_approval" || a.status === "approved")).map((a) => a.id!);
      const id = newId();
      change.insert.actions = [{
        id, orderId: order.id, kind: "option", title: option.title, body: option.status === "to_propose" ? "to_propose" : "",
        effect: { inputs: snapshot(rows, order, health, option), causes: causesOf(rows, order, today, health) }, status: decided ? "approved" : "pending_approval", requiredRole: "manager",
        createdBy: persona.id, decidedBy: decided ? persona.id : null, decidedAt: decided ? at : null,
      }];
      event("decision", `${option.title} ${decided ? "approved" : "suggested to the manager"}`, "action", id);
      return done();
    }
    case "approval": {
      const old = command.replaces ? current(rows.approvals.filter((a) => a.orderId === order.id)).find((a) => a.id === command.replaces) : null;
      if (command.replaces && !old) return fail("That approval was already changed. Reload and try again.", 409);
      /* What was asked and when it was due stays as first written: only the answer is added. */
      const { item, sentOn, answerDue } = old ?? command;
      if (old && !command.answeredOn) return fail("Enter the day the buyer answered.");
      if (old?.answeredOn) return fail("That answer is already recorded.", 409);
      if (sentOn > today) return fail("It cannot have been sent after today.");
      if (answerDue < sentOn) return fail("The answer is due before it was sent.");
      if (!old && !calendarOf(rows).isWorkingDay(answerDue)) return fail(`${dayName(answerDue)} is a day off.`);
      if (command.answeredOn && (command.answeredOn > today || command.answeredOn < sentOn)) return fail("The answer must be between the day it was sent and today.");
      const id = newId();
      change.insert.approvals = [{ id, orderId: order.id, item, sentOn, answerDue, answeredOn: command.answeredOn, recordedBy: persona.id, recordedAt: at, supersedesId: old?.id ?? null }];
      event("approval", command.answeredOn ? `The buyer answered on ${item.toLowerCase()}, ${dayName(command.answeredOn)} (due ${dayName(answerDue)})` : `${item} sent to the buyer, answer due ${dayName(answerDue)}`, "approval", id);
      return done();
    }
    case "cost_request": {
      const decision = costBasis(rows, order.id);
      const most = mostToAsk(decision);
      if (!decision || most === null) return fail("There is no added cost here to raise with the buyer.");
      if (decision.status === "approved" && inputsChanged(rows, order, decision, today)) return fail("The inputs changed since approval. Review the decision first.", 409);
      if (command.amount > most) return fail(`The added cost is $${num(most)}, so ask for no more than that.`);
      const { request } = costRequestOf(rows, decision.id!);
      if (request?.status === "approved") return fail("A request was already approved for this plan.", 409);
      const { inputs, causes } = decision.effect as DecisionEffect;
      const body = costRequestText({ order, buyer: rows.buyers.find((b) => b.id === order.buyerId)!.name, sender: rows.personas.find((p) => p.id === order.merchandiserId)!.name, inputs, causes: causes!, approvals: approvalsOf(rows, order.id, today), amount: command.amount });
      if (body !== command.seen) return fail("The request changed while you were reading it. Check it again.", 409);
      const decided = persona.role === "manager";
      if (request) change.rejectActions = [request.id!];
      const id = newId();
      change.insert.actions = [{ id, orderId: order.id, kind: "cost_request", title: "Request to share the cost", body, effect: { decisionId: decision.id, amount: command.amount }, status: decided ? "approved" : "pending_approval", requiredRole: "manager", createdBy: persona.id, decidedBy: decided ? persona.id : null, decidedAt: decided ? at : null }];
      event("cost", decided ? `Request to the buyer approved: share $${num(command.amount)} of $${num(most)}` : `Request for $${num(command.amount)} sent to the manager`, "action", id);
      return done();
    }
    case "notice": {
      const causes = causesOf(rows, order, today);
      if (!causes?.causes.length) return fail("No recorded delay is holding this order back, so there is nothing to tell the buyer.");
      const body = noticeText({ order, buyer: rows.buyers.find((b) => b.id === order.buyerId)!.name, sender: rows.personas.find((p) => p.id === order.merchandiserId)!.name, causes });
      if (body !== command.seen) return fail("The notice changed while you were reading it. Check it again.", 409);
      if (rows.actions.some((a) => a.orderId === order.id && a.kind === "notice" && a.body === body)) return fail("This notice was already approved.", 409);
      const id = newId();
      change.insert.actions = [{ id, orderId: order.id, kind: "notice", title: "Early notice to the buyer", body, effect: { days: causes.days, likely: causes.likely }, status: "approved", requiredRole: "merchandiser", createdBy: persona.id, decidedBy: persona.id, decidedAt: at }];
      event("email", "Early notice approved. It is sent from the merchandiser's own mail client.", "action", id);
      return done();
    }
    case "cost_reply": {
      const decision = costBasis(rows, order.id);
      const { request, reply } = decision ? costRequestOf(rows, decision.id!) : { request: null, reply: null };
      if (request?.status !== "approved") return fail("No approved request is waiting for an answer.");
      if (reply) return fail("The buyer's answer is already recorded.", 409);
      const asked = (request.effect as { amount: number }).amount;
      if (command.amount > asked) return fail(`The request was for $${num(asked)}.`);
      if (!command.note.trim()) return fail("Write what the buyer said.");
      const id = newId();
      change.insert.actions = [{ id, orderId: order.id, kind: "cost_reply", title: "Buyer's answer on the cost", body: command.note, effect: { requestId: request.id, amount: command.amount }, status: "executed", requiredRole: "merchandiser", createdBy: persona.id, decidedBy: persona.id, decidedAt: at }];
      event("cost", `${command.amount ? `The buyer agreed to pay $${num(command.amount)} of $${num(asked)}` : "The buyer refused to share the cost"}: ${command.note}`, "action", id);
      return done();
    }
    case "email": {
      const decision = decisionOf(rows, order.id);
      if (decision?.status !== "approved") return fail("The manager has not approved an option yet.");
      if (inputsChanged(rows, order, decision, today)) return fail("The inputs changed since approval. Ask the manager to review.", 409);
      const { inputs } = decision.effect as DecisionEffect;
      const buyer = rows.buyers.find((b) => b.id === order.buyerId)!.name;
      const fallback = templateOpening(buyer, order.style);
      const opening = command.opening ?? fallback;
      if (opening !== fallback) {
        const problem = proseProblem(opening, "email");
        if (problem) return fail(problem);
      }
      /* Composed here from the approved decision: the browser cannot alter a figure. */
      const body = emailText(draftEmail({ order, buyer, sender: rows.personas.find((p) => p.id === order.merchandiserId)!.name, needsBuyer: !!inputs.buyer, departures: inputs.departures, late: inputs.late, buyerAgreed: buyerAgreed(rows, order.id, inputs.buyer), opening }));
      if (body !== command.seen) return fail("The draft changed while you were reading it. Check it again.", 409);
      const id = newId();
      change.insert.actions = [{ id, orderId: order.id, kind: "buyer_email", title: "Buyer email", body, effect: { decisionId: decision.id, opening }, status: "approved", requiredRole: "merchandiser", createdBy: persona.id, decidedBy: persona.id, decidedAt: at }];
      event("email", "Buyer email approved. It is sent from the merchandiser's own mail client.", "action", id);
      return done();
    }
  }
}
