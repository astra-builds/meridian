# Meridian — Hackathon Implementation Plan

> Agreed 13 Dec 2026. The one plan: new ideas and changes of plan go here, not into new files. Companion to `CLAUDE.md` (the contract), which wins where they differ. The words to use are in the Glossary at the end.

Meridian is an **order-risk and decision desk**: which orders are at risk, why, what each way out costs, and what a person decides, built on live operational records.

- **Dates** (Aethermind rulebook): build 11 Dec 12:00 → 20 Dec 23:59; Demo Day and code freeze **Mon 21 Dec 14:00**. Slot: 8 min demo, 5 min business, 5 min Q&A. The demo clock is **Mon 21 Dec 09:41**.
- **Customer:** the factory pays, flat monthly fee tiered by lines, free pilot first.

## The product
`record → order health → at risk and why → compare options → a person decides → approved buyer email`

- **Screens:** Today, Orders (with "Can we take it?"), Materials, Floor entry, Analytics, Setup.
- **Personas:** Manager, Merchandiser, Operator. No buyer login.
- **Input:** forms. A supplier's note may be pasted into the promise form. No messages, inbox, email intake or WhatsApp.
- **Materials:** cross-order view of required, promised, received, outstanding and risk. Promises and arrivals are separate append-only events. No rolls, lots, warehouse or allocation.
- **AI, four tasks:** explain trade-offs; draft the buyer email; read a pasted supplier note; read a photo of a delivery slip.
- **Rule for every number:** it opens to show its source: a record, an entered figure (who, when) or a formula with its inputs.

## Split shipment: what can and cannot be claimed
Production is not tracked per colour, so Meridian never says how many pieces of a colour are finished.

| Figure | Source | Label |
|---|---|---|
| Pieces per colour | the PO | recorded |
| Fabric per piece per colour (metres, with wastage) | entered from costing | entered |
| Pieces the received fabric could make | metres received ÷ fabric per piece, capped at the colour's order quantity | **Estimate: could be produced, not finished goods** |
| Quantity ready to dispatch by the cutoff, per colour | entered by the operator | **Confirmed by floor** (a forecast, with name and time) |

- A confirmed quantity cannot exceed the fabric estimate for its colour, and the total cannot exceed packed so far plus what packing can add by the cutoff.
- Until confirmed, the option shows the estimate and **cannot be chosen**.
- Required metres is computed from pieces × fabric per piece, not typed.
- Seed: olive 8,750, navy 5,750, black 3,500 pieces at 1.6 m. Navy requirement becomes 9,200 m. The 4,000 m olive shortfall is 2,500 pieces; fabric in hand could make at most 15,500.

**Conditions**, each *unknown / confirmed / not allowed*, with who, when and a note:

| Condition | Applies to |
|---|---|
| Letter of credit allows partial shipment | split |
| Packing assortment allows a split | split |
| Buyer agrees | split, next vessel |
| Letter of credit allows the later shipment date | next vessel |

Any *not allowed* makes the option **Not possible**. Any letter-of-credit or packing *unknown* makes it **Conditional** and unchoosable. Buyer agreement may be pending: the manager can choose the option as **To propose**, and the email is then a request. It becomes a commitment only once agreement is recorded.

## The four options
**Baseline:** the whole order by sea on the booked vessel at budgeted cost. Added cost is measured against it. Every option covers the whole order. Outcomes are departure dates, not arrival dates.

| Option | Delivery outcome | Added cost | Inputs |
|---|---|---|---|
| Overtime | all on the booked vessel, or **Not possible** | extra line-hours × cost per line-hour | reported line rate, regular and maximum hours, cost per line-hour, fabric arrival date |
| Air everything | all flown on the projected completion date | pieces × chargeable kg per packed piece × (air − sea rate per kg) | kg, both rates |
| Split | part A on the booked vessel, part B flown when complete | part B pieces × kg × (air − sea) | confirmed quantity, kg, rates, conditions |
| Next vessel | all on the next vessel (what happens if nothing is done) | no added freight counted; **break-even discount equivalent to each other option's added cost** = that cost ÷ (pieces × FOB price) | next vessel dates, FOB, conditions |

- Fabric metres per piece (production) and chargeable kg per packed piece (freight) are separate fields and are never converted into each other.
- Not counted, and the screen says so: storage, handling, documents, bank charges, holding cost, any discount the buyer asks. The break-even is not a prediction of that discount.
- Daily overtime is capped at 10 hours/day (8 h regular + 2 h overtime) under the Bangladesh Labour Act 2006 (§§ 100, 102 & 108); weekly (60 h) and yearly-average (56 h) caps are not modelled.

Illustrative, if the floor confirms 15,500 (0.8 kg, $4/kg extra, FOB $12): air all $57,600 (break-even 26.7%); split $8,000 (3.7%).

## Facts from code, prose from AI
**Labels are code, unit-tested without any model:**
- *Lowest added freight or overtime cost*: among possible options, **excluding next vessel**, whose discount is unknown (it would otherwise always look cheapest).
- *Whole order departs earliest*.
- *Not possible: reason* and *Conditional: what is missing*.

**Explanation:** the model returns one short trade-off text per option id. Text with digits or ranking words is rejected for a template. A word filter is not complete, so the labels and figures sit above the text and are the authority.

**Buyer email:** code writes the quantities, dates and the commitment or request paragraph. The model writes only the opening and context, with no digits. Costs, rates and FOB are never sent to the model or put in the email. A person reads it before approving. Meridian records the approved text; it cannot control edits made in the person's mail client.

## Permissions (enforced in the API for whoever is signed in)
| Action | Manager | Merchandiser | Operator |
|---|---|---|---|
| Sees | all orders | own orders | own factory's orders, no money, options or emails |
| Floor report, and correcting it | view | view | **yes** |
| Record fabric arrival | view | view | **yes** |
| Record or revise supplier promise | view | **own orders** | view |
| Confirm ready-to-dispatch quantity | view | view | **yes** |
| Rates and fabric per piece | **all** | **own orders** | no |
| Shipment conditions | view | **own orders** | no |
| Choose and approve the option | **yes** | suggests | no |
| Approve the buyer email | view | **own orders** | no |
| Approve an early notice to the buyer | view | **own orders** | no |
| Record the buyer's reply and rebook | view | **own orders** | no |
| Record what the buyer must approve, and when they answered | view | **own orders** | view |
| Ask the buyer to share a cost | **approves** | prepares, **own orders** | no |
| Record the buyer's answer on the cost | view | **own orders** | no |
| Record what has shipped | view | **own orders** | view |
| Check whether a factory can take an order (totals over everyone's orders) | **yes** | **yes** | no |
| Analytics | all factories | any factory's load and lines, **own orders'** suppliers and costs | own factory, no money |
| Create and edit orders | **all** | **own orders** | no |
| Buyers and suppliers | **yes** | **yes** | no |
| Factories, lines, people and holidays | **yes** | no | no |
| Give and take access, backup, restore, reset | **yes** | no | no |

**History is never overwritten.** A correction, rate change, condition change or revised promise is a new row pointing at the old one, with who, when and (for corrections) why. An approved decision keeps a copy of the inputs it used; if any of them change later it is marked **Inputs changed, review**.

## The whole product (agreed 13 Dec, built)
The target: **one garment company runs its own orders in Meridian, from new order to shipped**, with real sign-in. Serving several separate companies stays out. Built by 13 Dec in five phases: every order works · your own data · close the loop (buyer's reply, rebooking, shipping, real dates, holidays) · accounts and safety (sign-in, limits, backup) · harden and release (browser and accessibility tests).

**Still out:** message inboxes, chat, warehouse inventory, ERP links, production planning.

## Next (14–18 Dec)
Agreed 14 Dec, after testing every role in a browser. A, B and C were built on 14 Dec. Feature freeze Sat 19 Dec. One branch and pull request per step.

**A. Make "late" honest (14–15 Dec)**
- A rebooked order must not be flagged "behind plan" for fabric it is still waiting for: restate each stage's plan from its projected finish, not from today's pace alone (`settle`, `projectFinish`).
- One `lateDays` per option: air parts against the agreed ex-factory date, the next vessel against the booked sailing. Late air freight goes out **To propose** and needs the buyer's yes, like "Move the flight".
- The option card and the buyer email say how many working days late. Code writes it. Kept with the decision.
- Not added: a letter-of-credit gate for late air. Ask the merchandiser.

**B. "Fabric must arrive by X" (16 Dec)**
- The latest arrival date at which the order still makes the vessel cut-off, computed by the projection, labelled *Estimated*. Shown on Materials, the order and the shortfall reason. If even today is too late, say so.

**C. Paste a supplier note (17 Dec)**
- On one material row already open: paste what the supplier sent, and AI fills quantity and date in the promise form. A person checks and saves. This reopens the "no pasted text" decision, and only this far.
- The model returns each value with the words it came from. Code checks the words are in the note, the numbers and weekday agree, and the date is not past. A failed field stays blank.
- With AI off, a small parser reads plain dates and quantities. The note is kept on the promise (limit 500). The screen says the note is sent to the model.
- **Cut** if it is not reliable by the night of 17 Dec.

**Docs and demo (18 Dec):** this file, `CLAUDE.md` (deferred list, a third AI task, invariant 6), `README.md`, the story copy, `npm run ai:warm`.

## Disruption decision support (19–20 Dec)
Agreed 19 Dec, after a washing head described Efficient ERP and we read FastReactPlan's pages. It reverses the headline "Whose delay, who pays" below. Everything built stays.

**Position.** Meridian is disruption decision support for garment factories. When something disrupts an order it estimates the impact, shows which recorded delays contributed, compares the ways out and keeps the evidence behind the decision. It works beside an ERP. No ERP connection is built: records are typed in, pasted from a message or read from a photo.

**Order of work:** 1 the method and its words · 2 a disruption across every order · 3 what to protect first · 4 an evidence check and early notice · 5 the story page and a full regression · 6 the limits in one place · 7 only if all that is merged: describing a disruption in words. Cut from 7, then 4, then 3. No new feature after 15:00 on Sun 20 Dec.

**1. Contributing delays.** `G(S)` is how many working days earlier an order would finish without the set of delays `S`, signed.
- *Alone* is `G` of one delay. *Shared* is `G(all)` less the sum of those. The *difference* is the lateness less `G(all)`: above zero it is not explained, below zero the plan had room the delays used up.
- The *range* is the least and most a delay adds over every combination of the others, up to five delays. It shows only when its ends differ. No formula divides shared days, because that is a question of fairness for the two companies.
- Nothing is cut off at zero. A negative effect is listed as unusual and supports no request. A run without a date is "cannot be estimated", not 0.
- Who chose a supplier and where a delay began are recorded. Who is liable is not assessed.
- **Reading a note:** code works out the day from the words ("next Monday" is the first Monday after today) and leaves it blank if the model read another. The pasted message is saved as it came. A slip's words are saved with the arrival and are called *format checked*, never matched to the photo.
- The 10-hour day is a set limit to confirm, not a ruling on the law. The order check covers sewing only.

**2. A disruption across every order** (`server/domain/disruption.ts`, screen **What if**). One supposed event: a factory closed, its output cut to a percentage, sewing lines stopped, a supplier late, or a loss and a late supplier together. It runs in the browser on the records already loaded, so it has no route and can save nothing. Managers and merchandisers only.
- Each order is tried by itself with the same `assess` and `buildOptions`. Output is worked through day by day.
- **Buffer:** working days the whole order could stop, starting today, and still be projected to make its booked cut-off.
- **Cost** has two levels: an order's cheapest way out that does not wait for a later vessel, and the sum of those. The best joint plan for a factory is not computed and never claimed. An order that would miss anyway is not added.
- A missing rate is named and counted, never zero. PO-2066 has no rates in the sample so the gap can be seen.
- "Show the working" comes from the same run as the result.

**3. What to protect first.** One factory with part of its output left, managers only. The output goes down a list, smallest buffer first, each order up to its normal day, and is compared with cutting every order alike by the same projection.
- It is a heuristic. A test tries every priority list on the sample: 4 factories (720, 120, 120 and 24 lists) under 8 cuts, 7,872 runs. The rule misses as few orders as the best list in all 32. In 17 no order is missed either way; of the other 15 it beats an equal cut in 13 and ties in 2.
- It counts orders missed. It does not look for the lowest cost, and mixed splits are not tried. At Gazipur, 50% for 12 days, it moves the miss to another order and costs more, and the screen says so. Never say *optimal*.

**4. Evidence check and early notice** (`server/domain/evidence.ts`). Beside each contributing delay: what is on record, what is missing and what only a person can look up, such as the order terms. Our own floor is held to the same standard. The merchandiser can approve an early notice to the buyer, written by code: dates, our own delay, the estimated effect, no cost and no request. Kept as an action of kind `notice`. It judges no one and does not say the evidence is enough.

**5. The story page** opens on *What does it hit? What contributed? What can we do?* and gains a What if chapter. A sewing report of 0 pieces slows an estimate and no longer wipes it out.

## To Demo Day (16–20 Dec)
Agreed 16 Dec, replacing the plan of 15 Dec and its "no new feature after 17 Dec" rule. Build window closes Sun 20 Dec 23:59; Mon 21 Dec is setup and polish, code freeze 14:00.

**Why.** Garment ERPs in Bangladesh already sell line dashboards and production planning. On the pages we read, none covers whose delay it was and who should pay. Meridian follows one order's journey, *accept → supply → make → rescue → ship → learn*, and sits beside an ERP, or stands alone in a factory without one.

**0. Small fixes.** Reset puts AI back to its starting mode. Each option shows the kg that go by air (pieces by air × chargeable kg per piece), blank without a weight. No CO2 figure.

**1. Whose delay, who pays (the headline).**
- A material records who chose its supplier, the factory or the buyer. Approvals the buyer owes are kept append-only: sent on, answer due, answered on.
- Code re-runs the projection with one delay removed at a time, and reports the side, the days it adds and whether the vessel would have been made without it. Days no single cause explains are shown as shared or other. Approvals are dated evidence and add no days.
- A cost request is offered only when the order would have made its vessel without the buyer's side. Code writes it, the factory's own delays included, with no FOB, rates or margins. The manager approves it, and the buyer's answer is recorded.
- This reverses "costs never go to the buyer" for this one document; the buyer email is unchanged. It is evidence for a negotiation, never called proof.

**2. Can we take this order?** Weekly sewing load in line-days against the lines a factory has, with and without a new order. Up to 100% is normal hours, to 125% is overtime, above that passes the 10-hour legal day. It gives the earliest date that fits. *Estimated*; nothing is saved.

**3. Sample history.** 59 finished orders over six months (`server/db/past.ts`), labelled illustrative. The 20 current orders do not change. The orders are invented; the daily swing of output against plan follows 691 real sewing-team days from a Bangladeshi factory (UCI "Productivity Prediction of Garment Employees", CC BY 4.0).

**4. Analytics.** Load past and ahead; lines (output, swings, downtime, never ranked); suppliers (promises kept); what late orders cost by side, also in monthly minimum wages. An operator who reports downtime can say why, from a fixed list. No price seasons, demand prediction, worker scores or loans: there are no records for them.

**5. Waiting on others.** Washing hand-over (pieces sent, returned, rewashed) after talking to a washing head. Reading a delivery slip: the operator photographs the challan, AI fills quantity and number, code converts Bangla digits, refuses another unit and warns above the outstanding quantity, and the operator checks beside the photo. Photos are not stored. Since 17 Dec the model is `gemini-3.5-flash-lite` (free tier): it had the figure right on three made-up printed slips, two in Bangla digits, where the free Nemotron read ১,২৫০ as 5,200. Handwriting and real slips are untested. It is cut if any real slip gives a confidently wrong quantity, or fewer than 4 of 5 are right.

**6. Interactive What-If Simulator on Options (17 Dec).** Manual, zero-AI, zero-write sensitivity preview on the Order screen's Options panel (`src/app/Options.tsx`, hidden from Operator via `see_money`).
- Pure in-memory simulation (`server/domain/whatif.ts`) overrides `rows` for the selected order and recomputes `assess()` and `buildOptions()` without touching the database across five levers: air freight rate (`$/kg`), FOB price (`$/piece`), split ready pieces (bounded by fabric-in-hand and packing capacity), missing material arrival date, and daily sewing/packing pace.
- Mounted above the "no decision needed" branch so simulating recovery (or simulating a delay on an on-track order) keeps the controls and **Reset to recorded** visible.
- Guardrails: prominent **Simulated · Illustrative what-if — nothing saved** banner (Invariant 10), Approve/Suggest and AI trade-off explanations disabled while any override is active (Invariant 15), and one-click reset to recorded records.

**Cut in this order:** slip reader, washing, the lines and suppliers cards, order check. Never step 1 or the existing demo. If factories turn out never to challenge a buyer, keep the causes as a better "why" and drop the cost request.

**SDG.** Target 9.4, resource-use efficiency in industry. The measure is kg of goods not flown, against flying everything. Not indicator 9.4.1, which counts fuel burnt by manufacturing.

**Outside the code:** a garments professional checks split shipments, who pays for delays, the cost method and Friday working. The Labour Act sections quoted are checked against the text. Redo the pitch deck. Free port 8787 on the demo laptop.

## Demo (8 min)
**Recorded, one order from start to finish.** PO-2048: 18,000 jackets, agreed 26 Dec, cut-off 29 Dec (0:30) · the supplier's message is pasted, AI points at the words, code works out the date, Nadia saves it (1:00) · 6 working days late and the vessel missed (0:45) · what contributed: 5, 0 and 1 not explained, and which evidence is missing (1:15) · four ways out with their formulas (1:00) · the manager approves, the early notice or request is ready (1:00).

**Hypothetical.** Say "none of this has happened". Reset, then What if: Dhaka · Unit 3 at 50% for 10 working days (1:15) · what to protect first, and who waits (0:45). The cost cliff is *Factory closed*: 3 days add nothing, the 4th $8,000.

**Close.** AI off, the same answers (0:30). The order check and Analytics are for the business part and Q&A.

## Say openly to judges
Meridian works beside an ERP; no ERP connection is built. No factory has used it on its own orders, and the projection has not been compared with real outcomes. Every sample figure is illustrative. Production is not tracked per colour. Orders are projected one by one. The limits are in one table in `README.md`. Supplier dates and ready quantities are people's statements. AI explains, drafts and reads a note; it calculates nothing, and a person saves what it read. A buyer must agree to any late departure.

## Industry check (pitch member, by 18 Dec)
1. When one colour's fabric is short, do you ship in parts? Who has to agree?
2. When late, how do you choose between air and a discount?
3. Do you know air rate, packed weight, fabric per piece and FOB well enough to enter them?

## Verification
- `npm run check` after each step; demo from a reset with AI `off`, `live` and network off.
- Every option's cost and break-even matches a hand calculation in tests.
- Confirmed quantity above the estimate is rejected; a *not allowed* condition disables its option.
- Each row of the permission table has an API test, including operator responses containing no money fields.
- A correction and a rate change leave the old row intact; an approved decision is flagged when inputs change.
- A draft contains no cost or rate; model text with digits falls back to the template.

## Architecture

```
Browser ─ React SPA (Vite)
  /        story (existing)
  /app/*   product: Today · Order · Materials · Floor entry
     │  JSON over fetch (TanStack Query, 5 s polling, refetch after writes)
     ▼
Hono API  /api/*    GET state · POST commands · POST ai/* · POST demo/*; the person from the session cookie
  ├─ server/domain/   pure TS, shared with the browser: progress, materials, projection, risks, options, checks
  ├─ server/modules/  commands (validate and permit) · repo (one transaction) · scope (what each role receives)
  └─ server/ai/       one LLM adapter, cache, checks, template fallbacks
     ▼
Drizzle ORM → libSQL: SQLite file locally · Turso when deployed
```

- **Tables** are defined in `server/db/schema.ts`; **contracts** (zod) in `shared/`.
- **Layout:** `src/components/` (story) · `src/ui/` · `src/app/` · `src/api/`; entry points `server/node.ts` (local) and `api/index.ts` (Vercel).
- **Commands:** `npm run dev`, `npm run check`, `npm run demo` (offline fallback for show day), `npm run db:remote` (resets the deployed data).
- The story page keeps passing fixtures from `src/data.ts` to `panels.tsx`; the app passes API data.

## Risk rules

| Rule | Fires when |
|---|---|
| `MATERIAL_SHORTFALL` | received + confirmed promises due by need-by < required |
| `BEHIND_PLAN` | good pieces to date trail the plan by more than 10% |
| `DELIVERY_SLIP` | projected ex-factory date is after the agreed one |
| `STALE_REPORT` | an active stage has no report after the cutoff hour |

- **Severity:** *At risk* when the projected slip exceeds the buffer to the vessel cutoff; *Watch* for a signal within the buffer; otherwise *On track*.
- **Projection:** a stage that has not begun starts on its planned date. Each material holds back only the stage that needs it, until its arrival date plus one day of inspection; sewing runs at the average of the last three reports, finishing and packing use planned durations. Labelled *Estimated* with these assumptions.

## Closing the loop

- **The buyer agrees:** the order's dates move to the agreed plan, the stage plan restarts from where the work stands, and need-by dates move to the promised ones. The risk then clears by calculation. The agreement covers those dates only.
- **The buyer refuses:** the option is ruled out and the order goes back to the manager.
- **Shipping:** only packed pieces can leave. An order closes when everything has left, or short with a reason. A wrong entry is taken back by a new record.

## AI gateway

Each task has zod-checked input and output, a cache key, a timeout (15 s, 40 s for a photo) and a fallback (a template, or typing it in), and returns `{output, source: model | cache | fallback}`. Models get only the facts they need, no tools and no database access.

## Parking lot

Ideas go here instead of into the code.

- A what-if in plain words (natural-language input) that fills the manual What-If Simulator's levers.

## Glossary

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
| **Supplier note** | Words a supplier sent, pasted to fill a promise form and kept on the promise. Not a message store. | message, inbox |
| **Cause** | One delay still holding an order back, with a side and the days won back if it had not happened. Estimated. | blame, fault |
| **Buffer** | Working days a whole order could stop, starting today, and still be projected to make its booked cut-off. | slack, spare days |
| **Disruption** | A supposed event on the What if screen. It has not happened and is not recorded. | incident, event |
| **Contributing delay** | A recorded delay and the working days it is estimated to add. | cause, fault |
| **Chosen by** | Who picked a supplier, the buyer or the factory. It does not say who answers for a delay. | side, liable party |
| **Approval** | Something the buyer must answer (lab dip, sample, trim card), with when it was sent, due and answered. Evidence only; it adds no days. | sign-off |
| **Cost request** | The text asking the buyer to share an added cost, approved by the manager. | claim, invoice |
| **Load** | Sewing work booked in a factory against the lines it has, in line-days. 100% is normal hours; 125% is the set limit of 10 hours a day. Estimated. | capacity utilisation, efficiency |
| **Line-day** | One sewing line working one normal day. | man-day |
| **Of plan** | A line's good pieces against its share of that order's daily plan. Lets different styles be compared. Never a ranking. | efficiency, performance score |
| **Kept promise** | Everything arrived by the first date the supplier gave. | on-time rate |
