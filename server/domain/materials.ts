type MaterialEvent = { id: string; kind: "receipt" | "commitment"; qty: number; date: string; state: "reported" | "confirmed" | "superseded"; supersedesId: string | null };

/** Received stock and confirmed promises are counted apart (invariant 2).
    A promise counts toward coverage only if it is due by the need-by date. */
export function coverage(requiredQty: number, needBy: string, events: MaterialEvent[]) {
  const replaced = new Set(events.map((e) => e.supersedesId));
  const live = events.filter((e) => e.state === "confirmed" && !replaced.has(e.id));
  const sum = (rows: MaterialEvent[]) => rows.reduce((total, e) => total + e.qty, 0);
  const received = sum(live.filter((e) => e.kind === "receipt"));
  const promised = live.filter((e) => e.kind === "commitment");
  const dueInTime = sum(promised.filter((e) => e.date <= needBy));
  return {
    received,
    committed: sum(promised),
    nextEta: promised.map((e) => e.date).sort()[0] ?? null,
    shortByNeedBy: Math.max(0, requiredQty - received - dueInTime),
  };
}
