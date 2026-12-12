# Glossary

Use these words in code, UI copy, issues and commits. Where a row lists words to avoid, don't use them as synonyms.

| Term | Meaning in Meridian | Avoid |
|---|---|---|
| **Order** | A buyer's purchase order (PO). In the MVP an order has one style, one factory and one shipment. | job, ticket, project |
| **PO number** | The human reference, e.g. `PO-2048`. Shown everywhere, but never the database key. | — |
| **Style** | The garment being made, e.g. "Utility jacket". | product, SKU |
| **Stage** | One step of the fixed route: `cutting → sewing → finishing → packing`. | phase (reserved for build phases), step, status |
| **Line** | A production line in a factory, e.g. Line 7 at Dhaka Unit 3. | workstation (not modelled) |
| **Operator** | The person who already compiles the daily production sheet (line data operator or IE). UI label: *Floor data*. | supervisor (for the persona) |
| **Working day** | A day the factory runs: not a Friday and not a listed holiday. | calendar day |
| **Production report** | An incremental daily entry, made by the operator, for one order, stage, line and date: good, reject and rework quantities, downtime, note. Append-only. | update, log |
| **Stage progress** | Accepted good quantity ÷ stage target. Shown per stage and **never averaged** into one order percentage. | overall progress |
| **Material requirement** | What an order needs of one material, and its **need-by** date. | BOM line |
| **Commitment** | A supplier's promise: quantity plus ETA. States: reported, confirmed, superseded. **Not stock.** | delivery, ETA (when you mean received) |
| **Receipt** | Material physically received into stores. | arrival (ambiguous) |
| **Coverage** | (received + confirmed commitments due by need-by) ÷ required. | availability |
| **Ex-factory date** | The agreed date the goods must leave the factory. | due date, deadline (in code) |
| **Shipment / milestone** | Shipping plan for an order (vessel cutoff, ETD) and its dated checkpoints. | — |
| **Message** | Communication a person added (pasted text or call note), or a simulated outbound send. It is **evidence**, never truth by itself. | chat, notification |
| **Proposal** | A candidate update derived from a message (category, PO, fields, confidence). Changes nothing until a person confirms it. | suggestion, extraction (for the record) |
| **Event** | An append-only record that something happened: report submitted, commitment changed, action approved. Powers the timeline, audit trail and evidence links. | activity, history row |
| **Risk** | A rule-detected exception on an order. It has a severity, reasons, evidence, an owner and a status. | alert, score, flag |
| **Reason** | One explanation line within a risk, linked to its evidence record. | cause (fine in UI copy) |
| **Severity** | One of `at_risk`, `watch` or `on_track`. UI labels: *At risk*, *Watch*, *On track*. | critical/warning/ok in new code |
| **Projected slip** | Estimated days late against the ex-factory date. Computed by code and labelled *Estimated*, with its assumptions. | forecast, probability |
| **Mitigation option** | A deterministic, pre-computed way to recover (overtime, split shipment, extension request), with its estimated effect. | recommendation (implies AI) |
| **Action** | Something Meridian prepares for a person to approve: apply a mitigation, send a buyer update. States: `draft → pending_approval → approved → executed`, or `rejected`. | task, job |
| **Persona** | A demo identity with a role (`manager`, `merchandiser`, `operator`, `buyer`) and a scope. Stands in for real auth. | user (for the demo identity), account |
| **Scope** | The records a persona may see or change. Enforced in API queries. | permissions (fine in prose) |
| **Demo clock** | The single source of "now" (`server/domain/clock.ts`), anchored at Mon 21 Dec 2026, 09:41. | `new Date()` in domain code |
| **AI mode** | `live` · `cached` · `off`. The demo must work in all three. | — |
| **Tier 0 / 1 / 2** | Code and rules / decision model (Decider) / generative LLM. People approve above all tiers. | "the AI" for Tier 0 work |
