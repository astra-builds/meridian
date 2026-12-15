# Meridian — Hackathon Implementation Plan

> Agreed 13 Dec 2026. Companion to `CLAUDE.md` (the contract) and `GLOSSARY.md` (the words). `CLAUDE.md` wins where they differ.

Meridian is an **order-risk and decision desk**: which orders are at risk, why, what each way out costs, and what a person decides, built on live operational records.

- **Dates** (Aethermind rulebook): build 11 Dec 12:00 → 20 Dec 23:59; Demo Day and code freeze **Mon 21 Dec 14:00**. Slot: 8 min demo, 5 min business, 5 min Q&A. The demo clock is **Mon 21 Dec 09:41**.
- **Customer:** the factory pays, flat monthly fee tiered by lines, free pilot first.

## The product
`record → order health → at risk and why → compare options → a person decides → approved buyer email`

- **Screens:** Today, Order, Materials, Floor entry.
- **Personas:** Manager, Merchandiser, Operator. No buyer login.
- **Input:** forms only. No messages, Inbox, pasting, email intake or WhatsApp.
- **Materials:** cross-order view of required, promised, received, outstanding and risk. Promises and arrivals are separate append-only events. No rolls, lots, warehouse or allocation.
- **AI, two tasks:** explain trade-offs; draft the buyer email.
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

## The whole product (agreed 13 Dec)

The PO-2048 story works end to end on the API. The target is now wider: **one garment company runs its own orders in Meridian, from new order to shipped**, with real sign-in. Serving several separate companies stays out.

### Phase 1: every order works (13–14 Dec)
- Enter rates, weights, prices and hours for any order.
- An operator for every factory.
- Orders not yet started appear in Floor entry.
- The manager can reject a suggestion.
- A wrong fabric arrival can be corrected.
- Each risk reason opens its record; a failed calculation says so instead of breaking the page.
- The network diagram is drawn from the records.

*Done when any order can go late, be costed, decided and emailed.*

### Phase 2: your own data (14–15 Dec)
- Create and edit orders: colours, stage plan, materials and shipment.
- Manage buyers, suppliers and lines.

*Done when an empty database can be filled entirely through the app.*

### Phase 3: close the loop (15–16 Dec)
- Record the buyer's reply; on agreement, rebook the dates and clear the risk.
- Mark orders shipped so they leave the active list.
- Today's real date, keeping the fixed clock only for sample data.
- Editable holiday list.

*Done when an order goes from created to shipped.*

### Phase 4: accounts and safety (16–17 Dec)
- Real sign-in replacing the role switcher.
- Limits on sign-in attempts and AI calls.
- Backup and export.
- Stay fast as history grows (a change currently reloads all records).

*Done when a stranger with the link can see and change nothing.*

### Phase 5: harden and release (17–19 Dec)
- Browser tests in the repo.
- Keyboard, screen-reader and phone fixes.
- Faster first load.
- Merge to `main`.

**Still out:** message reading, chat, warehouse inventory, ERP links, production planning.

**Outside the code:** a merchandiser checks split shipments and the cost method (by 18 Dec). The daily overtime cap (10 h/day) is checked against the Bangladesh Labour Act 2006 (§§ 100, 102 & 108).

## Demo (8 min)
Problem (0:45) · Today (1:00) · floor entry with the 18,500 typo (1:30) · supplier promise slips (1:00) · why, four options, labels, conditions (2:00) · explain, choose, draft, approve (1:15) · fabric arrives; AI off (0:30).

## Say openly to judges
Production is not tracked per colour. Shared line capacity is not modelled. Supplier dates and ready quantities are people's statements. AI explains and drafts; it calculates nothing.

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

Each of the two tasks has zod-checked input and output, a cache key, a 15 s timeout and a template fallback, and returns `{output, source: model | cache | fallback}`. Models get only the facts they need, no tools and no database access.

## UX rules

- Every important value shows its source and time.
- State words: *Planned · Reported · Confirmed · Estimated · Proposed · Stale*.
- Anything red has a reason, an owner and a next action.
- AI text is visibly marked. It is never the only path to data.
- Motion only to show change. Keep both themes readable.
- Floor entry: few fields, large targets, numeric keypad, and a preview of the effect.

## Parking lot

Ideas go here instead of into the code.

- A what-if in plain words that only fills the options calculator's inputs.
