import { STAGE_KEYS, StageKey } from "../../shared/enums.js";

type Report = { id: string; stage: StageKey; good: number; correctsId?: string | null };

/** The rows that count: a corrected row is kept in history but not summed. */
export function effectiveReports<T extends Report>(reports: T[]): T[] {
  const corrected = new Set(reports.map((r) => r.correctsId));
  return reports.filter((r) => !corrected.has(r.id));
}

/** Accepted good quantity per stage against its target (invariant 1). Never averaged. */
export function stageProgress(stages: { stage: StageKey; targetQty: number }[], reports: Report[]) {
  const counted = effectiveReports(reports);
  const inRouteOrder = [...stages].sort((a, b) => STAGE_KEYS.indexOf(a.stage) - STAGE_KEYS.indexOf(b.stage));
  return inRouteOrder.map(({ stage, targetQty }) => {
    const good = counted.filter((r) => r.stage === stage).reduce((sum, r) => sum + r.good, 0);
    return { stage, good, target: targetQty, pct: targetQty ? Math.round((good / targetQty) * 100) : 0 };
  });
}
