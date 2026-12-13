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
| **Needed for** | The stage a material holds back while it is missing: fabric for cutting, trims for sewing, cartons for packing. | — |
| **Commitment** | A supplier's promise: quantity plus ETA, recorded by a person with a note on how it was received. UI label: *Supplier promise*. States: reported, confirmed, superseded. **Not stock.** | delivery, ETA (when you mean received) |
| **Receipt** | Material physically received into stores. | arrival (ambiguous) |
| **Coverage** | (received + confirmed commitments due by need-by) ÷ required. | availability |
| **Ex-factory date** | The agreed date the goods must leave the factory. | due date, deadline (in code) |
| **Shipment / milestone** | Shipping plan for an order (vessel cutoff, ETD) and its dated checkpoints. | — |
| **Event** | An append-only record that something happened: report submitted, promise revised, option approved. Powers the timeline, audit trail and evidence links. | activity, history row |
| **Risk** | A rule-detected exception on an order. It has a severity, reasons, evidence, an owner and a status. | alert, score, flag |
| **Reason** | One explanation line within a risk, linked to its evidence record. | cause (fine in UI copy) |
| **Severity** | One of `at_risk`, `watch` or `on_track`. UI labels: *At risk*, *Watch*, *On track*. | critical/warning/ok in new code |
| **Projected slip** | Estimated days late against the ex-factory date. Computed by code and labelled *Estimated*, with its assumptions. | forecast, probability |
| **Option** | One of four computed ways to handle a late order: overtime, air everything, split shipment, next vessel. | recommendation (implies AI) |
| **Baseline** | The whole order by sea on the booked vessel at budgeted cost. Added cost is measured against it. | current plan (ambiguous) |
| **Added cost** | Freight or overtime cost above the baseline, from factory-entered rates. | loss, ROI |
| **Break-even discount** | The share of order FOB value at which waiting costs the same as another option's added cost. | predicted discount |
| **Fabric per piece** | Metres of fabric one garment of a colour uses, with wastage. Used only to estimate what fabric could make. | weight |
| **Chargeable kg per piece** | Freight weight of one packed garment. Used only for freight cost. | consumption |
| **Could be made** | Pieces the received fabric allows. An estimate, never finished goods. | available, ready |
| **Ready to dispatch** | Quantity the operator confirms can ship by the cutoff. | produced |
| **Condition** | Something a split or later shipment depends on (letter of credit, packing, buyer agreement): `unknown`, `confirmed` or `not_allowed`. | assumption |
| **Departure** | Pieces that left the factory, by sea or air, recorded by the merchandiser. | shipment (the booking) |
| **Closed order** | Everything has left, or it was closed short with a reason. It leaves the active lists. | done, archived |
| **Rebook** | Move an order to the plan the manager approved and, if needed, the buyer agreed. | reschedule |
| **Decision** | The option a manager chose, with a copy of the inputs used. It is **to propose** while buyer agreement is pending. | recommendation |
| **Action** | Something a person approves: a chosen option or a buyer email. States: `draft → pending_approval → approved → executed`, or `rejected`. | task, job |
| **Persona** | A demo identity with a role (`manager`, `merchandiser`, `operator`) and a scope. Stands in for real auth. The buyer is a record, not a persona. | user (for the demo identity), account |
| **Scope** | The records a persona may see or change. Enforced in API queries. | permissions (fine in prose) |
| **Demo clock** | The single source of "now" (`server/domain/clock.ts`), anchored at Mon 21 Dec 2026, 09:41. | `new Date()` in domain code |
| **AI mode** | `live` · `cached` · `off`. The demo must work in all three. | — |
