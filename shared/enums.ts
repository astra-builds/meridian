/* Words from GLOSSARY.md, shared by the schema, the API and the UI. */
export const ROLES = ["manager", "merchandiser", "operator", "buyer"] as const;
export const STAGE_KEYS = ["cutting", "sewing", "finishing", "packing"] as const;
export const SEVERITIES = ["at_risk", "watch", "on_track"] as const;
export const RISK_RULES = ["MATERIAL_SHORTFALL", "BEHIND_PLAN", "DELIVERY_SLIP", "STALE_REPORT"] as const;
export const SUPPLIER_KINDS = ["fabric", "trims", "wash"] as const;
export const MATERIAL_EVENT_KINDS = ["receipt", "commitment"] as const;
export const MATERIAL_EVENT_STATES = ["reported", "confirmed", "superseded"] as const;
export const MESSAGE_CHANNELS = ["pasted", "call_note", "simulated"] as const;
export const MESSAGE_STATUSES = ["new", "proposed", "confirmed", "rejected", "sent"] as const;
export const PROPOSAL_METHODS = ["decider", "llm", "rules", "person"] as const;
export const PROPOSAL_STATUSES = ["pending", "confirmed", "rejected", "reversed"] as const;
export const ACTION_STATUSES = ["draft", "pending_approval", "approved", "executed", "rejected"] as const;

export type Role = (typeof ROLES)[number];
export type StageKey = (typeof STAGE_KEYS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type RiskRule = (typeof RISK_RULES)[number];
