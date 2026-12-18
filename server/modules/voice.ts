/* Read-only scoped summary and zero-mutation dry-run preview for the local
   voice sidecar. Stored money, rates and FOB never leave here. */
import type { Command } from "../../shared/commands.js";
import { STAGE_KEYS } from "../../shared/enums.js";
import type { VoicePreviewDetails, VoicePreviewResult } from "../../shared/voice.js";
import { decisionOf, inputsChanged, type DecisionEffect } from "../domain/decision.js";
import { assess } from "../domain/health.js";
import { buildOptions, inputsOf } from "../domain/options.js";
import { can, type Persona } from "../domain/permissions.js";
import { checkReport } from "../domain/report.js";
import type { Rows } from "../domain/rows.js";
import { execute } from "./commands.js";
import type { Context } from "./outcome.js";
import { scopeRows } from "./scope.js";

export function voiceSummary(all: Rows, persona: Persona, today: string, own: boolean, aiMode: string) {
  const rows = scopeRows(all, persona);
  const buyerName = (id: string) => rows.buyers.find((b) => b.id === id)?.name ?? id;
  const factoryName = (id: string) => rows.factories.find((f) => f.id === id)?.name ?? id;

  const assessed = rows.orders.map((order) => ({ order, health: assess(rows, order, today) }));
  const active = assessed.filter((x) => !x.health.closed);
  const shippedCount = assessed.length - active.length;

  return {
    persona: { id: persona.id, name: persona.name, role: persona.role, factoryId: persona.factoryId ?? null },
    today,
    own,
    aiMode,
    shippedCount,
    buyers: rows.buyers.map((b) => ({ id: b.id, name: b.name })),
    suppliers: rows.suppliers.map((s) => ({ id: s.id, name: s.name, kind: s.kind })),
    factories: rows.factories.map((f) => ({ id: f.id, name: f.name })),
    lines: rows.lines.map((l) => ({ id: l.id, name: l.name, stage: l.stage, factoryId: l.factoryId })),
    merchandisers: rows.personas.filter((p) => p.role === "merchandiser").map((p) => ({ id: p.id, name: p.name })),
    holidays: rows.holidays.map((h) => ({ date: h.date, name: h.name })),
    orders: active.map(({ order, health }) => {
      const seeMoney = can(persona, "see_money", order);
      const { conditions } = inputsOf(rows, order);
      const built = seeMoney ? buildOptions(rows, order, health, today) : null;
      const decision = seeMoney ? decisionOf(rows, order.id) : null;
      const decisionInputs = decision ? (decision.effect as DecisionEffect).inputs : null;

      return {
        poNumber: order.poNumber,
        style: order.style,
        buyer: buyerName(order.buyerId),
        factory: factoryName(order.factoryId),
        qty: order.qty,
        exFactoryDate: order.exFactoryDate,
        shipCutoff: order.shipCutoff,
        severity: health.severity,
        slipDays: health.slipDays,
        projected: health.projected,
        stages: health.stages.map((s) => ({ stage: s.stage, good: s.good, target: s.target, pct: s.pct })),
        risks: health.risks.map((r) => ({
          rule: r.rule,
          title: r.title,
          owner: r.owner,
          reasons: r.reasons.map((x) => x.text),
        })),
        materials: health.materials.map((m) => ({
          id: m.id,
          item: m.item,
          colour: m.colour,
          unit: m.unit,
          required: m.required,
          received: m.received,
          outstanding: m.outstanding,
          needBy: m.needBy,
          coveredBy: m.coveredBy,
          shortByNeedBy: m.shortByNeedBy,
          canMake: m.canMake,
          promises: m.promises.map((p) => ({ id: p.id, qty: p.qty, date: p.date })),
        })),
        ...(seeMoney && built
          ? {
              conditions: conditions.map((c) => ({ kind: c.kind, state: c.state })),
              options: {
                needed: built.needed,
                lowestCost: built.lowestCost,
                earliest: built.earliest,
                options: built.options.map((o) => ({
                  id: o.id,
                  title: o.title,
                  status: o.status,
                  notes: o.notes,
                  departures: o.departures,
                  departsBy: o.departsBy,
                })),
              },
              decision: decision
                ? {
                    status: decision.status,
                    title: decision.title,
                    option: decisionInputs?.option ?? null,
                    stale: decision.status === "approved" && inputsChanged(rows, order, decision, today),
                  }
                : null,
            }
          : {}),
      };
    }),
  };
}

function poOf(rows: Rows, command: Command): string | null {
  if ("po" in command) return command.po;
  if ("requirementId" in command) {
    const orderId = rows.materialRequirements.find((r) => r.id === command.requirementId)?.orderId;
    return rows.orders.find((o) => o.id === orderId)?.poNumber ?? null;
  }
  if (command.type === "order_create") return command.order.poNumber;
  return null;
}

function summaryFallback(rows: Rows, command: Command): string {
  if (command.type === "setup") return `${command.record.id ? "Update" : "Add"} ${command.record.kind}: ${command.record.name}`;
  if (command.type === "remove") {
    const listMap = { buyer: rows.buyers, supplier: rows.suppliers, factory: rows.factories, line: rows.lines, person: rows.personas, holiday: rows.holidays };
    const found = listMap[command.kind].find((x) => x.id === command.id);
    return `Remove ${command.kind}: ${found?.name ?? command.id}`;
  }
  return `Save ${command.type}`;
}

export function previewVoiceCommand(rows: Rows, persona: Persona, command: Command, context: Context): VoicePreviewResult {
  const outcome = execute(rows, persona, command, context);
  if (!outcome.ok) return { ok: false, status: outcome.status, error: outcome.error };

  const po = poOf(rows, command);
  const summary = outcome.change.insert.events?.[0]?.summary ?? summaryFallback(rows, command);
  const warnings: string[] = [];
  let preview: VoicePreviewDetails | undefined;

  if (command.type === "report") {
    const order = rows.orders.find((o) => o.poNumber === command.po)!;
    const checked = checkReport(rows, order, command.draft, context.today);
    warnings.push(...checked.warnings);
    if (checked.duplicate) warnings.push(`Replaces earlier report (${checked.duplicate.good} good pieces).`);
    const before = assess(rows, order, context.today);
    const after = assess(
      {
        ...rows,
        productionReports: [
          ...rows.productionReports,
          {
            ...command.draft,
            id: "preview",
            orderId: order.id,
            reportedBy: persona.id,
            reportedAt: context.at,
            correctsId: checked.duplicate?.id ?? null,
          },
        ],
      },
      order,
      context.today,
    );
    const idx = STAGE_KEYS.indexOf(command.draft.stage);
    preview = {
      stageProgress: `${before.stages[idx].pct}% → ${after.stages[idx].pct}%`,
      projectedBefore: before.projected.likely,
      projectedAfter: after.projected.likely,
      severityBefore: before.severity,
      severityAfter: after.severity,
    };
  }

  return { ok: true, command, summary, po, warnings, ...(preview ? { preview } : {}) };
}
