# Meridian — Hackathon Implementation Plan

> Agreed 13 Dec 2026. The one plan: new ideas and changes of plan go here, not into new files. Companion to `CLAUDE.md` (the contract), which wins where they differ. The words to use are in the Glossary at the end.

Meridian is an **order-risk and decision desk**: which orders are at risk, why, what each way out costs, and what a person decides, built on live operational records.

- **Dates** (Aethermind rulebook): build 11 Dec 12:00 → 20 Dec 23:59; Demo Day and code freeze **Mon 21 Dec 14:00**. Slot: 8 min demo, 5 min business, 5 min Q&A. The demo clock is **Mon 21 Dec 09:41**.
- **Customer:** the factory pays, flat monthly fee tiered by lines, free pilot first.

## The product
`record → order health → at risk and why → compare options → a person decides → approved buyer email`

- **Screens:** Today, Order, Materials, Floor entry.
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
| Record the buyer's reply and rebook | view | **own orders** | no |
| Record what has shipped | view | **own orders** | view |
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

## To Demo Day (15–20 Dec)
Agreed 15 Dec. Order matters: the stop rules come before the features.

**D. Goods flown (16 Dec).** Each option shows the kg that go by air: pieces by air × chargeable kg per piece, with its formula. Blank without a weight. No CO2 figure.

**E. Read a delivery slip (16–17 Dec).** On the arrival form, the operator photographs the supplier's challan and AI fills the quantity and challan number. They check it beside the photo and save. This reopens "no uploads" and "no Bangla" for this one form only.
- The model copies words; code turns Bangla digits into numbers, adds lots of the same material, refuses a slip in another unit, and warns above the outstanding quantity.
- Code cannot compare the answer with the photo, and the screen says so. Photos are not stored.
- It needs its own model. On five made-up printed slips (15 Dec) the model used for text invented Bangla quantities; `meta/muse-ember-1.1:free` had every quantity right in the nine calls that completed, and misread one challan number. Handwriting and real slips are untested.
- **Cut** on the night of 17 Dec if any real slip gives a confidently wrong quantity, or fewer than 4 of 5 are right. Printed slips only is the fallback.

**Stop rules.** No new feature after 17 Dec. Without a garments professional by 18 Dec, split shipment leaves the headline. On 19 Dec a failing demo step is the only thing worked on.

**SDG.** Target 9.4, resource-use efficiency in industry. The measure is kg of goods not flown, against flying everything. Not indicator 9.4.1, which counts fuel burnt by manufacturing.

**Outside the code:** a merchandiser checks split shipments, the cost method, Friday working and the question in A (by 18 Dec). The Labour Act sections quoted for the overtime cap are checked against the text. Redo the pitch deck. Free port 8787 on the demo laptop.

## Demo (8 min)
Problem (0:45) · Today (1:00) · floor entry with the 18,500 typo (1:30) · supplier promise slips: paste their note (1:00) · why, four options, labels, conditions (2:00) · explain, choose, draft, approve (1:15) · fabric arrives; AI off (0:30).

## Say openly to judges
Production is not tracked per colour. Shared line capacity is not modelled. Supplier dates and ready quantities are people's statements. AI explains, drafts and reads a note; it calculates nothing, and a person saves what it read. A buyer must agree to any late departure.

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

- A what-if in plain words that only fills the options calculator's inputs.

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
