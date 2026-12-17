/* What a command may ask the database to do, and how it is refused. */
import type { SETUP_KINDS } from "../../shared/commands.js";
import type { Rows } from "../domain/rows.js";

export type SetupKind = (typeof SETUP_KINDS)[number];
/** An order as it now stands. The plan is replaced; the records made against it are not. */
export type OrderWrite = {
  order: Rows["orders"][number];
  stages: Rows["orderStages"];
  colours: Rows["orderColours"];
  shipment: Rows["shipments"][number];
  materials: Rows["materialRequirements"];
  removedMaterials: string[];
};
export type Change = {
  insert: Partial<Pick<Rows, "productionReports" | "materialEvents" | "figures" | "conditions" | "approvals" | "dispatchConfirmations" | "departures" | "actions" | "events">>;
  rejectActions: string[];
  /** A decision that has been carried out, and when. */
  executeAction?: { id: string; at: string };
  order?: OrderWrite;
  /** Rows of the company's own lists, added or renamed. */
  setup?: Partial<Pick<Rows, "buyers" | "suppliers" | "factories" | "lines" | "personas" | "holidays">>;
  remove?: { kind: SetupKind; id: string };
};
export type Failure = { status: 400 | 403 | 404 | 409; error: string };
export type Outcome = ({ ok: true } & { change: Change }) | ({ ok: false } & Failure);
export type Context = { today: string; at: string; newId: () => string; accountId?: string };

export const fail = (error: string, status: Failure["status"] = 400): Outcome => ({ ok: false, status, error });
