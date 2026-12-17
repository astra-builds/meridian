/* Words from the Glossary in docs/PLAN.md, shared by the schema, the API and the UI. */
export const ROLES = ["manager", "merchandiser", "operator"] as const;
export const STAGE_KEYS = ["cutting", "sewing", "finishing", "packing"] as const;
export const SEVERITIES = ["at_risk", "watch", "on_track"] as const;
export const RISK_RULES = ["MATERIAL_SHORTFALL", "BEHIND_PLAN", "DELIVERY_SLIP", "STALE_REPORT"] as const;
export const SUPPLIER_KINDS = ["fabric", "trims", "wash"] as const;
/* Who picked the supplier. One the buyer named counts on the buyer's side. */
export const CHOOSERS = ["factory", "buyer"] as const;
export const MATERIAL_EVENT_KINDS = ["receipt", "commitment"] as const;
export const MATERIAL_EVENT_STATES = ["reported", "confirmed", "superseded"] as const;
/* Figures a person enters. History is kept: a change is a new row. */
export const FIGURE_NAMES = ["fob_per_piece", "kg_per_piece", "air_rate_per_kg", "sea_rate_per_kg", "fabric_per_piece", "regular_hours", "max_hours", "overtime_cost_per_line_hour"] as const;
export const CONDITION_KINDS = ["lc_partial_shipment", "packing_split", "buyer_agrees_split", "lc_later_date", "buyer_agrees_later"] as const;
export const CONDITION_STATES = ["unknown", "confirmed", "not_allowed"] as const;
/* Why a line stood still. Kept as the note of a floor report. */
export const DOWNTIME_REASONS = ["Waiting for fabric or trims", "Machine breakdown", "Power or gas cut", "Style change", "Too few workers", "Quality problem", "Other"] as const;
export const SHIP_MODES = ["sea", "air"] as const;
export const ACTION_STATUSES = ["draft", "pending_approval", "approved", "executed", "rejected"] as const;

export type Role = (typeof ROLES)[number];
export type StageKey = (typeof STAGE_KEYS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type RiskRule = (typeof RISK_RULES)[number];
