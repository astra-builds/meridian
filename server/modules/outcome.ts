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
  insert: Partial<Pick<Rows, "productionReports" | "materialEvents" | "figures" | "conditions" | "dispatchConfirmations" | "actions" | "events">>;
  rejectActions: string[];
  order?: OrderWrite;
  /** Rows of the company's own lists, added or renamed. */
  setup?: Partial<Pick<Rows, "buyers" | "suppliers" | "factories" | "lines" | "personas">>;
  remove?: { kind: SetupKind; id: string };
};
export type Failure = { status: 400 | 403 | 404 | 409; error: string };
export type Outcome = ({ ok: true } & { change: Change }) | ({ ok: false } & Failure);
export type Context = { today: string; at: string; newId: () => string };

export const fail = (error: string, status: Failure["status"] = 400): Outcome => ({ ok: false, status, error });
