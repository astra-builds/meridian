/* The API described for people: an OpenAPI document built from the same zod
   schemas the routes check, so it cannot drift from what the server accepts. */
import { z } from "zod";
import { AiBody, AiModeBody, Command, ConfirmBody, ReadNoteBody, ReadSlipBody } from "../shared/commands.js";
import { AccessBody, FirstAccountBody, PasswordBody, SignInBody } from "./auth/routes.js";

const schema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any", target: "openapi-3.0" });
const json = (s: z.ZodType) => ({ required: true, content: { "application/json": { schema: schema(s) } } });
const ok = (description: string) => ({ description, content: { "application/json": { schema: { type: "object" } } } });
const failed = { description: "Refused, with a plain error message", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } };

type Op = { tag: string; summary: string; body?: z.ZodType; manager?: boolean; open?: boolean; query?: [string, string][]; path?: [string, string][] };
const route = ({ tag, summary, body, manager, open, query = [], path = [] }: Op) => ({
  tags: [tag],
  summary,
  description: [open ? "No sign-in needed." : "Needs a signed-in session.", manager ? "Manager only." : ""].filter(Boolean).join(" "),
  ...(open ? { security: [] } : {}),
  parameters: [
    ...path.map(([name, description]) => ({ name, in: "path", required: true, description, schema: { type: "string" } })),
    ...query.map(([name, description]) => ({ name, in: "query", required: false, description, schema: { type: "string" } })),
  ],
  ...(body ? { requestBody: json(body) } : {}),
  responses: { 200: ok("Done"), 400: failed, 401: failed, 403: failed },
});

const ROUTES: Record<string, Record<string, Op>> = {
  "/health": { get: { tag: "System", summary: "Is the API up?", open: true } },
  "/openapi.json": { get: { tag: "System", summary: "This document", open: true } },
  "/session": { get: { tag: "Accounts", summary: "Who is signed in, or whether the first account is still to be made", open: true } },
  "/sign-in": { post: { tag: "Accounts", summary: "Sign in; sets an HttpOnly session cookie", body: SignInBody, open: true } },
  "/first-account": { post: { tag: "Accounts", summary: "Create the first account, the manager (local runs only)", body: FirstAccountBody, open: true } },
  "/sign-out": { post: { tag: "Accounts", summary: "End this session" } },
  "/password": { post: { tag: "Accounts", summary: "Change your own password", body: PasswordBody } },
  "/accounts": {
    get: { tag: "Accounts", summary: "Who has access", manager: true },
    post: { tag: "Accounts", summary: "Give or take away access", body: AccessBody, manager: true },
  },
  "/state": { get: { tag: "Records", summary: "Every record this person may see, scoped and redacted by role", query: [["order", "Also load this order's full detail"], ["since", "Answer { unchanged: true } if nothing moved since this version"]] } },
  "/commands": { post: { tag: "Records", summary: "Every write: one checked command, validated, permitted and applied in one transaction", body: Command } },
  "/orders": { get: { tag: "Records", summary: "Orders with their health: at risk, why, projected finish" } },
  "/orders/{po}": { get: { tag: "Records", summary: "One order: stages, materials, risks with evidence, options, decision", path: [["po", "Order number, e.g. PO-2048"]] } },
  "/load": { get: { tag: "Records", summary: "Sewing load by week for a factory (Can we take it?)", query: [["factory", "Factory id"]] } },
  "/analytics": { get: { tag: "Records", summary: "Counts from past records: lines, stops, suppliers, late-order costs", query: [["factory", "Factory id"]] } },
  "/ai/explain": { post: { tag: "AI", summary: "Word the trade-offs between computed options (no figures sent to the model)", body: AiBody } },
  "/ai/draft": { post: { tag: "AI", summary: "Draft the opening of the buyer email (code writes every figure)", body: AiBody } },
  "/ai/read-note": { post: { tag: "AI", summary: "Read a pasted supplier note; code checks the words and works out date and quantity", body: ReadNoteBody } },
  "/ai/read-slip": { post: { tag: "AI", summary: "Read a photo of a delivery slip; the person compares it with the photo", body: ReadSlipBody } },
  "/demo/reset": { post: { tag: "Demo", summary: "Restore the sample and its clock (keeps the AI cache)", body: ConfirmBody, manager: true } },
  "/demo/empty": { post: { tag: "Demo", summary: "Start with no records", body: ConfirmBody, manager: true } },
  "/demo/ai-mode": { post: { tag: "Demo", summary: "Set AI to live, cached or off", body: AiModeBody, manager: true } },
  "/backup": { get: { tag: "Backups", summary: "Download every record as gzipped JSON (no passwords)", manager: true } },
  "/restore": { post: { tag: "Backups", summary: "Replace every record from a backup (header x-confirm: replace all records)", manager: true } },
};

export const openApi = () => ({
  openapi: "3.0.3",
  info: {
    title: "Meridian API",
    version: "1.0.0",
    description:
      "Disruption decision support for garment factories. The browser reads `/api/state` and writes through `/api/commands`. Every write also needs the header `x-meridian: 1`. Code computes every number; a model only words text or points at words in a note or slip; a person approves.",
  },
  servers: [{ url: "/api" }],
  components: { securitySchemes: { session: { type: "apiKey", in: "cookie", name: "meridian_session" } } },
  security: [{ session: [] }],
  paths: Object.fromEntries(Object.entries(ROUTES).map(([path, ops]) => [path, Object.fromEntries(Object.entries(ops).map(([method, op]) => [method, route(op)]))])),
});
