import { current } from "./history.js";

type MaterialEvent = { id: string; kind: "receipt" | "commitment"; qty: number; date: string; state: "reported" | "confirmed" | "superseded"; supersedesId?: string | null };

/** Received stock and confirmed promises are counted apart (invariant 2).
    A promise counts toward coverage only if it is due by the need-by date. */
export function coverage(requiredQty: number, needBy: string, events: MaterialEvent[]) {
  const live = current(events).filter((e) => e.state === "confirmed");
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

const cents = (n: number) => Math.round(n * 100) / 100;

/** A requirement carries its own figure, or it is pieces × fabric per piece. */
export function requiredQty(stored: number | null, pieces?: number, perPiece?: number) {
  if (stored !== null) return stored;
  if (pieces === undefined || perPiece === undefined) throw new Error("Cannot compute the fabric required: pieces or fabric per piece is missing");
  return cents(pieces * perPiece);
}

/** Pieces the received fabric could make. An estimate, never finished goods. */
export function couldBeMade(received: number, perPiece: number, pieces: number) {
  return Math.min(pieces, Math.floor(cents(received) / perPiece + 1e-9));
}
