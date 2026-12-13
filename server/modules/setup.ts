/* The company's own lists: buyers, suppliers, factories, lines and people. */
import type { Command } from "../../shared/commands.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import { may, type Persona } from "../domain/permissions.js";
import type { Rows } from "../domain/rows.js";
import { fail, type Change, type Context, type Outcome, type SetupKind } from "./outcome.js";

const LIST = { buyer: "buyers", supplier: "suppliers", factory: "factories", line: "lines", person: "personas", holiday: "holidays" } as const;
const permitted = (persona: Persona, kind: SetupKind) => may(persona, kind === "buyer" || kind === "supplier" ? "manage_partners" : "manage_company");
const save = (setup: Change["setup"]): Outcome => ({ ok: true, change: { insert: {}, rejectActions: [], setup } });

export function saveSetup(rows: Rows, persona: Persona, { record }: Extract<Command, { type: "setup" }>, { newId }: Context): Outcome {
  if (!permitted(persona, record.kind)) return fail("Your role cannot change this list.", 403);
  const list: { id: string; name: string; factoryId?: string | null }[] = rows[LIST[record.kind]];
  const existing = record.id ? list.find((x) => x.id === record.id) : undefined;
  if (record.id && !existing) return fail("That entry no longer exists.", 404);
  if (record.kind === "holiday") {
    if (rows.holidays.some((h) => h.id !== record.id && h.date === record.date)) return fail("That date is already a holiday.");
    return save({ holidays: [{ id: existing?.id ?? newId(), date: record.date, name: record.name }] });
  }
  const peers = record.kind === "line" ? list.filter((x) => x.factoryId === record.factoryId) : list;
  if (peers.some((x) => x.id !== record.id && x.name.toLowerCase() === record.name.toLowerCase())) return fail(`${record.name} is already on the list.`);
  const id = existing?.id ?? newId();

  switch (record.kind) {
    case "buyer":
      return save({ buyers: [{ id, name: record.name }] });
    case "supplier":
      return save({ suppliers: [{ id, name: record.name, kind: record.supplies }] });
    case "factory":
      if (existing) return save({ factories: [{ id, name: record.name }] });
      return save({
        factories: [{ id, name: record.name }],
        lines: [
          ...Array.from({ length: record.sewingLines }, (_, i) => ({ id: newId(), factoryId: id, stage: "sewing" as const, name: `Line ${i + 1}` })),
          ...STAGE_KEYS.filter((stage) => stage !== "sewing").map((stage) => ({ id: newId(), factoryId: id, stage, name: `${stage[0].toUpperCase()}${stage.slice(1)} section` })),
        ],
      });
    case "line": {
      const old = rows.lines.find((l) => l.id === record.id);
      if (!rows.factories.some((f) => f.id === record.factoryId)) return fail("Choose a factory.");
      if (old && (old.factoryId !== record.factoryId || old.stage !== record.stage)) return fail("A line keeps its factory and stage. Add a new line instead.");
      return save({ lines: [{ id, factoryId: record.factoryId, stage: record.stage, name: record.name }] });
    }
    case "person": {
      const old = rows.personas.find((p) => p.id === record.id);
      if (old && old.role !== record.role) return fail("A person keeps their role. Add a new person instead.");
      if (record.role === "operator" && !rows.factories.some((f) => f.id === record.factoryId)) return fail("Choose the operator's factory.");
      return save({ personas: [{ id, name: record.name, role: record.role, factoryId: record.role === "operator" ? record.factoryId : null }] });
    }
  }
}

/** Only something no record points at can go; the rest is history. */
export function removeSetup(rows: Rows, persona: Persona, { kind, id }: Extract<Command, { type: "remove" }>, context?: Pick<Context, "accountId">): Outcome {
  if (!permitted(persona, kind)) return fail("Your role cannot change this list.", 403);
  const entry = (rows[LIST[kind]] as { id: string; name: string }[]).find((x) => x.id === id);
  if (!entry) return fail("That entry no longer exists.", 404);
  const reported = new Set(rows.productionReports.map((r) => r.lineId));
  const used = {
    holiday: () => false,
    buyer: () => rows.orders.some((o) => o.buyerId === id),
    supplier: () => rows.materialRequirements.some((m) => m.supplierId === id),
    factory: () => rows.orders.some((o) => o.factoryId === id) || rows.personas.some((p) => p.factoryId === id) || rows.lines.some((l) => l.factoryId === id && reported.has(l.id)),
    line: () => reported.has(id),
    person: () =>
      id === persona.id ||
      (context?.accountId !== undefined && id === context.accountId) ||
      (rows.personas.find((p) => p.id === id)?.role === "manager" && rows.personas.filter((p) => p.role === "manager").length <= 1) ||
      rows.orders.some((o) => o.merchandiserId === id) || rows.productionReports.some((r) => r.reportedBy === id) || rows.materialEvents.some((e) => e.actorId === id) ||
      rows.figures.some((f) => f.enteredBy === id) || rows.conditions.some((c) => c.recordedBy === id) || rows.dispatchConfirmations.some((c) => c.confirmedBy === id) ||
      rows.departures.some((d) => d.recordedBy === id) || rows.actions.some((a) => a.createdBy === id || a.decidedBy === id) || rows.events.some((e) => e.actorId === id),
  }[kind]();
  if (used) return fail(`${entry.name} is in use, so it cannot be removed.`);
  return { ok: true, change: { insert: {}, rejectActions: [], remove: { kind, id } } };
}
