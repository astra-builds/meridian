# Meridian — Hackathon Implementation Plan

> Written Wed 2 Dec 2026, revised Sun 13 Dec · Current phase: **1** · Companion to `CLAUDE.md` (the contract) and `GLOSSARY.md` (the words).
> Precedence: `CLAUDE.md` > this file > the Product & Architecture Playbook. The playbook is the long-term vision. For this hackathon, scope is set here.

**The goal:** build the smallest coherent version of Meridian that makes the whole concept feel real. That means one story, told end to end, on real (seeded) data, with AI where it actually helps and a person approving anything consequential.

---

## 13 Dec revision (overrides anything below that disagrees)

Agreed by the team on 13 Dec. Meridian is an **order-risk and decision desk**: which orders are at risk, why, what each way out costs, and what a person decides, built on live operational records.

- **Still valid below:** the stack and layout in §4, the gateway idea in §5 (one LLM, cache, fallback, AI mode), and the UX rules in §7.
- **No longer valid below:** the buyer persona and view, messages, the Inbox, the Decider, Ask Meridian, Bangla/Banglish, the seed story's supplier message, and the old demo script, phases, schedule and deck outline.
- **Dates** (Aethermind rulebook): build 11 Dec 12:00 → 20 Dec 23:59; Demo Day and code freeze **Mon 21 Dec 14:00**. Slot: 8 min demo, 5 min business, 5 min Q&A. The demo clock is **Mon 21 Dec 09:41**.
- **Customer:** the factory pays, flat monthly fee tiered by lines, free pilot first.

### The product
`record → order health → at risk and why → compare options → a person decides → approved buyer email`

- **Screens:** Today, Order, Materials, Floor entry.
- **Personas:** Manager, Merchandiser, Operator. No buyer login.
- **Input:** forms only. No messages, Inbox, pasting, email intake or WhatsApp.
- **Materials:** cross-order view of required, promised, received, outstanding and risk. Promises and arrivals are separate append-only events. No rolls, lots, warehouse or allocation.
- **AI, two tasks:** explain trade-offs; draft the buyer email.
- **Rule for every number:** it opens to show its source: a record, an entered figure (who, when) or a formula with its inputs.

### Split shipment: what can and cannot be claimed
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

### The four options
**Baseline:** the whole order by sea on the booked vessel at budgeted cost. Added cost is measured against it. Every option covers the whole order. Outcomes are departure dates, not arrival dates.

| Option | Delivery outcome | Added cost | Inputs |
|---|---|---|---|
| Overtime | all on the booked vessel, or **Not possible** | extra line-hours × cost per line-hour | reported line rate, regular and maximum hours, cost per line-hour, fabric arrival date |
| Air everything | all flown on the projected completion date | pieces × chargeable kg per packed piece × (air − sea rate per kg) | kg, both rates |
| Split | part A on the booked vessel, part B flown when complete | part B pieces × kg × (air − sea) | confirmed quantity, kg, rates, conditions |
| Next vessel | all on the next vessel (what happens if nothing is done) | no added freight counted; **break-even discount equivalent to each other option's added cost** = that cost ÷ (pieces × FOB price) | next vessel dates, FOB, conditions |

- Fabric metres per piece (production) and chargeable kg per packed piece (freight) are separate fields and are never converted into each other.
- Not counted, and the screen says so: storage, handling, documents, bank charges, holding cost, any discount the buyer asks. The break-even is not a prediction of that discount.
- The legal overtime cap is checked against the Labour Act before coding.

Illustrative, if the floor confirms 15,500 (0.8 kg, $4/kg extra, FOB $12): air all $57,600 (break-even 26.7%); split $8,000 (3.7%).

### Facts from code, prose from AI
**Labels are code, unit-tested without any model:**
- *Lowest added freight or overtime cost*: among possible options, **excluding next vessel**, whose discount is unknown (it would otherwise always look cheapest).
- *Whole order departs earliest*.
- *Not possible: reason* and *Conditional: what is missing*.

**Explanation:** the model returns one short trade-off text per option id. Text with digits or ranking words is rejected for a template. A word filter is not complete, so the labels and figures sit above the text and are the authority.

**Buyer email:** code writes the quantities, dates and the commitment or request paragraph. The model writes only the opening and context, with no digits. Costs, rates and FOB are never sent to the model or put in the email. A person reads it before approving. Meridian records the approved text; it cannot control edits made in the person's mail client.

### Permissions (enforced in the API; identity is simulated by a persona switcher)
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

**History is never overwritten.** A correction, rate change, condition change or revised promise is a new row pointing at the old one, with who, when and (for corrections) why. An approved decision keeps a copy of the inputs it used; if any of them change later it is marked **Inputs changed, review**.

### Build
**Remove:** buyer role and persona (`shared/enums.ts`, `server/domain/permissions.ts`, `server/modules/orders.ts`, `server/db/seed.ts`); `messages` and `proposals` tables with enums, DTOs and seed rows. The buyer 404 test becomes a merchandiser-to-merchandiser 404 test.

**Schema** (`server/db/schema.ts`, one new migration): colour quantities; fabric per piece; cost rates; shipment conditions; dispatch confirmations; next vessel on shipments; correction reason; note on material events. Decisions reuse `actions`.

**Domain** (pure, tested): `projection.ts`, `risk.ts`, `options.ts`. Reuse `coverage()`, `stageProgress()`, `addWorkingDays()`, `canSeeOrder()`.

**Screens:** reuse `src/components/panels.tsx` and the views in `CommandCenter.tsx`.

**AI** (`server/ai/`): one LLM, cache in `ai_calls`, template fallback, `live` / `cached` / `off`.

### Schedule
| Date | Work |
|---|---|
| Sun 13 | Docs and commit; remove buyer and messages; migration |
| Mon 14 | Projection, risk rules; report, correction, promise and arrival writes; Today and Order on the API |
| Tue 15 | Floor entry; Materials view |
| Wed 16 | Options, rates, conditions, confirmation. LLM key needed |
| Thu 17 | Decision, approval, template emails; **full demo twice with AI off**; go public |
| Fri 18 | AI tasks and checks; interview result |
| Sat 19 | Feature freeze; fix states |
| Sun 20 | Rehearse, backup video, README |
| Mon 21 | Code freeze 14:00 |

**Cut order:** overtime option; then split becomes estimate-only; then AI explanation. No stretch features. Without industry confirmation by 18 Dec, split leaves the headline.

### Demo (8 min)
Problem (0:45) · Today (1:00) · floor entry with the 18,500 typo (1:30) · supplier promise slips (1:00) · why, four options, labels, conditions (2:00) · explain, choose, draft, approve (1:15) · fabric arrives; AI off (0:30).

### Say openly to judges
Production is not tracked per colour. Shared line capacity is not modelled. Supplier dates and ready quantities are people's statements. AI explains and drafts; it calculates nothing.

### Industry check (pitch member, by 18 Dec)
1. When one colour's fabric is short, do you ship in parts? Who has to agree?
2. When late, how do you choose between air and a discount?
3. Do you know air rate, packed weight, fabric per piece and FOB well enough to enter them?

### Verification
- `npm run check` after each step; demo from a reset with AI `off`, `live` and network off.
- Every option's cost and break-even matches a hand calculation in tests.
- Confirmed quantity above the estimate is rejected; a *not allowed* condition disables its option.
- Each row of the permission table has an API test, including operator responses containing no money fields.
- A correction and a rate change leave the old row intact; an approved decision is flagged when inputs change.
- A draft contains no cost or rate; model text with digits falls back to the template.

---

## 0. Inputs and constraints

| Input | What it means for the plan |
|---|---|
| Playbook v1.0 (30 Nov 2026) | Strong principles and data model, written for a production multi-tenant SaaS. Most of its breadth is deferred. |
| Existing repo | Vite 7 + React 19 + Tailwind 4 + framer-motion. Contains a 10-section scroll story (`src/components/*`) and a clickable Command Center (`src/components/CommandCenter.tsx`, `src/components/panels.tsx`) with a role switch and dark/light themes. **All data is hardcoded** (`src/data.ts` plus constants inside `CommandCenter.tsx`). There is no backend, router, persistence or tests. The build emits one HTML file (`vite-plugin-singlefile`). The brand kit is in `brand/logo/`. |
| Timeline | Preliminary: **7-slide deck of what we will build, within 3 days (by Sat 5 Dec)**. If selected: **final project show Mon 14 Dec**. About 11 build days. |
| Team | Two people (assumed from playbook §18.4). If it's one person, apply the "behind schedule" cuts from day one. |
| Constraints | Free or free-tier tools only. No paid APIs, no Docker. Easy local dev and simple deployment. |

The preliminary judges the **idea and the plan**. The final judges a **working, believable product**. The order of work follows from that:

1. Lock the story and the deck.
2. Build one vertical slice that works with **AI switched off**.
3. Add AI where it earns its place.
4. Polish and rehearse.

---

## 1. Verdict on the playbook

**Keep. These are the product:**
- The promise: know what is happening → understand what is at risk → coordinate what happens next.
- One canonical operational model, with provenance on important values. A message is evidence, not truth.
- Hybrid intelligence: code for facts, a decision model for bounded judgement, an LLM for language, people for accountable decisions.
- Rules-first, explainable risk with reasons and evidence.
- The demo narrative in playbook §18.2 (PO-2048).

**Challenge and simplify:**

| Playbook idea | Hackathon decision | Why |
|---|---|---|
| Multi-tenant, row-level security, tenant isolation | One implicit tenant and no `tenant_id` column | Judges never see it, and it adds a filter to every query. |
| RBAC plus ABAC with real auth | Four demo **personas** switched in the header. Scope is enforced in API queries and buyer responses are redacted. | Shows the real principle (backend enforcement) in 10 seconds of demo for about half a day of work. |
| 10 navigation areas | 5 views plus an assistant drawer | Quality, shipment and network become sections or panels, not pages. |
| Connector pipeline (staging → mapping → validation → review → canonical) | One `ingestMessage()` and one `submitProductionReport()` path. A demo simulator calls the same path a webhook would. | Keeps the architectural seam for about 5% of the work. |
| Model gateway for many providers | Two adapters (Decisions API, OpenAI-compatible chat) behind five named tasks | Enough to prove the gateway is replaceable. |
| Event history vs current state | An append-only `events` table for history and evidence, plus current-state columns written in the same transaction | We get the timeline and the "why" chain without projection infrastructure. |
| Size/colour matrix, split POs, subcontracting, many-to-many containers | One style, one factory, a fixed 4-stage route and one shipment per PO | Realism comes from believable numbers, not schema breadth. |
| Maker-checker for high-impact changes | A single approval step. Maker-checker only for cost-bearing mitigations (SHOULD). | Still shows that approval depends on impact (§11.3). |
| Decision model routes assistant queries | Regex/keyword router first, Decider only when it misses | Demo questions are predictable, and this saves free quota. |
| Optional second-model verification | A **deterministic grounding check**: every number and date in an LLM answer must exist in the facts given to it | Cheaper, stronger and explainable. §9.9 already prefers it. |
| Realtime updates and notifications | Poll every 5 s | Looks live with no infrastructure. |

**Fix in the existing prototype, which contradicts the playbook:**
- Invented numbers: `risk: 87` scores and "On-time forecast 92%". Replace them with a **severity**, **projected slip days** and a computed count ("17 of 20 projected on time").
- `src/components/Intelligence.tsx` says orders are ranked "from learned patterns". We are not training models. Rewrite it to "ranked by explicit rules; a decision model sorts ambiguous messages".
- Inconsistent dates: "Mon 12" and "Wed 12" appear in the same week. One **demo clock** will drive every date.

---

## 2. Scope

### MUST BUILD (the demo spine)

| # | Item | Why it's essential |
|---|---|---|
| M1 | SQLite data model + one deterministic seed scenario (6 hand-authored story orders + ~14 generated background orders) + **Reset demo** | Everything reads from it. Reset makes the demo repeatable. |
| M2 | Personas (Manager, Merchandiser, Supervisor, Buyer), with scope enforced in the API and buyer field redaction | Shows role-appropriate visibility and trust. |
| M3 | Command Center: computed KPIs, an attention list (risks with reasons), production pace, materials at risk, upcoming shipments, activity feed | **What is happening / what is at risk.** |
| M4 | Orders list + **Order workspace**: stage progress per stage, plan vs actual, materials (commitment vs receipt), shipment milestones, linked messages, timeline, Why panel, actions | The hub where every thread of the story meets. |
| M5 | **Supervisor daily report** (mobile-first form), with validation and idempotency, triggering recalculation | Proves the data is live and structured. |
| M6 | **Rules risk engine**: material shortfall, behind plan, delivery slip projection, stale report. Each risk has reasons, evidence links and projected slip days. | **Why**, without any AI. |
| M7 | **Inbox**: simulated message intake → classify, match PO, extract → human confirms → commitment changes → risk recomputes | The communication-to-event workflow (§6.5). |
| M8 | **Actions**: mitigation options with computed effects, buyer update draft, approve/reject, simulated send, audit trail | **What should happen next**, with a person approving. |
| M9 | AI layer: gateway, Decider (classify + match), LLM (explain-why, drafts), cache, fallbacks, AI-mode switch | Intelligence where it earns its place. |
| M10 | **Ask Meridian** drawer: fixed, scoped read functions with cited answers | Natural-language access that retrieves facts rather than inventing them. |
| M11 | Demo controls: reset, inject the next scripted message, AI mode | Makes the live demo deterministic and safe. |
| M12 | Routes `/` (existing story) and `/app/*` (product); remove the single-file build | Deep links and the phone form need real URLs. |

### SHOULD BUILD (if on schedule; each is pinned to a phase)

| # | Item | Phase |
|---|---|---|
| S1 | Deployed URL (Vercel + Turso free tier), with the same reset | 1 (2-hour timebox), else 5 |
| S2 | Maker-checker: Merchandiser proposes a cost-bearing mitigation, Manager approves | 3 |
| S3 | Quality: seeded QC inspections in the Order workspace, plus a reject-rate rule | 2 |
| S4 | Buyer-reply-pending rule (PO-2051: buyer question unanswered for more than 24 h) | 2 |
| S5 | Production report correction (a correction event; the original is kept) | 2 |
| S6 | Supplier reply loop: after a follow-up is sent, a demo control injects the supplier's reply | 3 |
| S7 | Manager daily briefing (LLM summary of open risks, with a template fallback) | 4 |
| S8 | Network panel driven from data (edge status derived from risks) | 5 |
| S9 | Quick jump: ⌘K / `/` to open a PO by number | 5 |

### STRETCH (only after Phase 5 is done)

1. A supplier message in Banglish/Bangla, classified and matched correctly. Strong signal for local RMG judges.
2. CSV PO import with validation and rejected-row diagnostics, through the same path a future ERP adapter would use.
3. A "Data sources" strip showing simulated connectors (WhatsApp, ERP, Sheets) with last-sync times.
4. Decider `score` to rank inbox messages by urgency.
5. An installable supervisor form (PWA) with an offline queue.

### DO NOT BUILD NOW

- Multi-tenancy, organisations, row-level security, tenant admin.
- Real authentication: sign-up/login, passwords, SSO, invitations.
- Real WhatsApp Cloud API, email intake, ERP connectors, Google Sheets sync, carrier tracking APIs.
- Microservices, queues/workers, cron, event streaming, websockets, Docker, Kubernetes, observability stacks.
- Vector DBs, RAG, embeddings, chat memory, autonomous agents, LLM tool-calling over the database, text-to-SQL.
- Capacity planning, scheduling optimisation, what-if simulators, Gantt/planning boards, ML risk prediction, "on-time probability".
- Size/colour matrices, split POs, subcontractor routes, multi-PO containers, BOM explosion, unit conversion.
- Settings pages, master-data admin, a rules editor, configurable stage templates.
- Notifications (email/SMS/push), file uploads, document management, PDF export.
- A native mobile app. Internationalisation (beyond the stretch Banglish message).
- Costing, invoicing, finance.
- CI pipelines, coverage targets, load tests, and model-evaluation harnesses beyond a 15-message golden set.

---

## 3. The core experience

### The one story

PO-2048 (Northgate Apparel · utility jacket · 50,000 pcs · Dhaka Unit 3) is quietly slipping:
- Line 7 is behind plan.
- The fabric supplier pushes the remaining shell fabric back two days by WhatsApp.
- Meridian connects the two, projects the ex-factory slip, explains why with evidence, and prepares the options and the buyer message.
- A person decides. The buyer sees only what they should.

**A contrasting order** (PO-2066) has a 2-day laundry delay that the buffer absorbs. It stays at Watch with no slip. This shows the engine reasons about need-by dates and buffers, not just any delay. Playbook §10.2 makes this point.

### Demo script (target 4–5 minutes; a 2-minute cut skips beats 2 and 7)

| Beat | Persona | What the judge sees | What's real underneath |
|---|---|---|---|
| 0 | — | (Optional, 30 s) Story page: fragmentation → "Enter Meridian" | Existing landing page |
| 1 | Manager | Command Center at 09:41: 20 orders, 1 at risk, 2 on watch, each with a one-line reason and an owner | KPIs and risks computed by the rules engine from the DB |
| 2 | Supervisor (phone-width window) | Submits today's Line 7 sewing for PO-2048 (e.g. 1,850 good vs 2,500 plan). The manager window updates within 5 s. | Validated, idempotent report → recalculation → new "behind plan" reason |
| 3 | — (demo control) | A WhatsApp-style message arrives from Rashid · Alba Fabrics: "The remaining fabric will arrive Wednesday." | `POST /api/ingest/message`, the same path a real webhook adapter would call |
| 4 | Merchandiser | The Inbox shows a proposal: *Material ETA change* · *PO-2048* (Alba also owes fabric on PO-2063, so the match was ambiguous) · new ETA Wed 16 Dec. The merchandiser confirms. | Decider classifies and picks the PO from code-narrowed candidates. Code resolves "Wednesday" to a date. Human confirmation creates the commitment event. |
| 5 | Merchandiser | PO-2048 turns **At risk**: projected ex-factory Fri 18 → Tue 22 Dec (+4 days). The Why panel lists three reasons, each linked to its evidence (message, commitment, Line 7 reports). "Explain" gives a short narrative with citations. | Deterministic projection and reasons. The LLM only phrases the verified facts, and the grounding check passes. |
| 6 | Merchandiser → Manager | Mitigation options with computed effects (Saturday overtime on L7–L8, split shipment, request extension). The merchandiser picks one and drafts the buyer update; the manager approves the cost-bearing option. | Deterministic option templates. LLM draft that stays editable. Action state machine. Approval is written to the timeline. |
| 7 | Buyer (Northgate) | Sees PO-2048 with the revised milestone and the update message, but no supplier names, internal notes or costs. Asks "What about PO-2051?" → "I can't find PO-2051 in your orders." | Server-side scope and redaction, not a UI filter or a prompt |
| 8 | — | Close on the timeline (who, what, source, when) and the AI status line ("Decisions: Decider · Language: <model> · Facts: rules") | Audit events plus the `ai_calls` log |

### Seed scenario sketch

Tune the numbers in Phase 1 so the arithmetic lands exactly.

| PO | Buyer · style | Factory | Role in the story | After the demo |
|---|---|---|---|---|
| PO-2048 | Northgate · Utility jacket · 50,000 | Dhaka U3 (L7, L8) | Hero: behind plan, then a fabric ETA slip | At risk → mitigation approved |
| PO-2051 | Halden & Co · Rib tee | Gazipur U1 | Buyer fit question unanswered for 26 h (S4) | Watch |
| PO-2057 | Mareno · Chino | Chattogram U2 | Healthy, in packing | On track |
| PO-2060 | Northgate · Fleece zip | Dhaka U3 | Shares Unit 3 capacity. The buyer persona's second order. | On track |
| PO-2063 | Solstice · Poplin shirt | Gazipur U1 | Alba also owes fabric here, so the message's PO is ambiguous | On track |
| PO-2066 | Halden & Co · Denim jacket | Chattogram U2 | Laundry dryer down 2–3 days, absorbed by buffer | Watch, no slip |
| ~14 more | generated with a seeded RNG | all | Density, so tables feel real | Mostly on track |

- **Demo clock:** `DEMO_TODAY = Mon 14 Dec 2026` (the show day), starting at 09:41. Wall time runs forward from the last reset.
- Every date in the seed, the story copy and the deck derives from this clock.
- Suppliers: Alba Fabrics, Kumo Trims, Pearl Laundry, Sahin Yarn.
- Factories: Dhaka U3, Gazipur U1, Chattogram U2 (plus Narayanganj U4 as an alternative wash or overtime site).

---

## 4. Architecture

### Shape

Each box below is a folder in one repo. It runs as one process locally and one serverless function when deployed.

```
Browser ─ React SPA (Vite)
  /        story (existing)
  /app/*   product: Command Center · Orders · Order workspace · Inbox · Actions · Report · Ask drawer
     │  JSON over fetch (TanStack Query, 5 s polling, invalidate on write)
     ▼
Hono API  /api/*            thin route handlers, persona context from a cookie/header
  ├─ server/domain/   pure TS: progress, coverage, projection, risk rules, mitigation options, permissions, clock   ← unit-tested
  ├─ server/modules/  orders · production · materials · inbox · actions · assistant · demo   (DB reads/writes + domain calls)
  └─ server/ai/       gateway: tasks → adapters (OpenRouter Decisions, OpenAI-compatible chat) + cache + grounding + fallbacks
     ▼
Drizzle ORM → libSQL: SQLite file locally · Turso free tier when deployed
```

### Stack decisions

Each choice must answer: does it materially improve the demo?

| Concern | Choice | Demo value / reason | Rejected |
|---|---|---|---|
| Frontend | Keep Vite + React 19 + Tailwind 4 + framer-motion. Add `react-router` and `@tanstack/react-query`. Remove `vite-plugin-singlefile`. | Reuses all the existing polish. Routing gives deep links and the phone form. | Next.js migration: about a day of churn for nothing the judges see. |
| API | **Hono** (TypeScript), with `@hono/node-server` locally and the `hono/vercel` handler when deployed | Tiny, typed, the same code in both places, zod validation | Express (untyped), NestJS (heavy), separate services |
| DB | **SQLite via libSQL + Drizzle** (`data/meridian.db` locally, Turso free tier deployed) | Zero setup and no Docker. **Works offline at the venue.** Reset in milliseconds. Relational, so the playbook's model fits. | Postgres/Neon: fine, but needs an account and network for local dev. Supabase: Docker for self-hosting. |
| Validation and types | **zod** schemas in `shared/`, used by both server and client | One contract for two people working in parallel. Also validates AI outputs. | Hand-written types |
| Live feel | Polling every 5 s plus invalidation after mutations | Two windows stay in sync during the demo | Websockets/SSE |
| Auth | Persona cookie set by the header switcher. Middleware resolves persona → role + scope. | Demonstrates backend scope enforcement | Auth providers |
| Tests | **Vitest** on `server/domain/*`, plus one golden scenario test, plus a smoke script | Protects the arithmetic the story depends on | E2E suites, CI gates |
| Charts | Hand-rolled SVG in the existing style | Brand consistency | Chart libraries |
| Dev | `npm run dev` = Vite (proxying `/api`) + `tsx watch` API, via `concurrently` | One command for both people | `vercel dev` (needs login, flaky) |
| Show day | `npm run demo` = production build served by the Node API + SQLite, on the laptop | No network dependency except optional AI | Relying on venue Wi-Fi |

### Target repo layout

```
src/
  components/        existing story sections (keep; copy/date fixes only)
  ui/                shared primitives extracted from panels.tsx (Panel, Chip, Kpi, status colors, theme)
  app/               product: routes, views, hooks
  api/               typed fetch client + TanStack Query hooks
server/
  index.ts           Hono app (all routes mounted)
  node.ts            local/demo entry (serves dist/ in production mode)
  db/                schema.ts · client.ts · seed.ts
  domain/            clock · progress · materials · projection · risk · mitigations · permissions (pure)
  modules/           orders · production · inbox · actions · assistant · demo
  ai/                gateway · decisions · chat · grounding · prompts/ · fallbacks
shared/              zod schemas + DTO types
api/[[...route]].ts  Vercel entry → server/index.ts
data/                SQLite file (gitignored)
```

`panels.tsx` components move to **props-driven**. The story keeps passing the static fixtures from `src/data.ts`, and the app passes API data. The story never breaks.

### Data model (18 small tables)

| Table | Key fields | Notes |
|---|---|---|
| `personas` | id, name, role, buyer_id?, factory_id? | Demo identities with no passwords. Role ∈ manager · merchandiser · supervisor · buyer. |
| `buyers`, `suppliers`, `factories`, `lines` | id, name (supplier.kind: fabric/trims/wash; line.factory_id) | Master data, seeded |
| `orders` | id, po_number, buyer_id, merchandiser_id, factory_id, style, qty, ex_factory_date, ship_cutoff | One style and one factory per PO |
| `order_stages` | order_id, stage, seq, target_qty, planned_start, planned_end, daily_plan | Fixed route: cutting → sewing → finishing → packing |
| `production_reports` | order_id, stage, line_id, report_date, good, reject, rework, downtime_min, note, reported_by, **idempotency_key UNIQUE**, corrects_id? | Append-only |
| `material_requirements` | order_id, item, kind, unit, required_qty, need_by, supplier_id | |
| `material_events` | requirement_id, kind (`receipt` / `commitment`), qty, date, state (reported/confirmed/superseded), source_type, source_id, actor | **A commitment is not a receipt** |
| `shipments`, `shipment_milestones` | order_id, route, vessel, booking_cutoff, etd · kind, planned_at, actual_at | 1:1 with an order. Many-to-many deferred. |
| `qc_inspections` (S3) | order_id, stage, inspected, passed, defects_json | |
| `messages` | **external_id UNIQUE**, channel, direction, party_type, party_id, sender_name, body, sent_at, order_id?, status | Raw evidence. Channel is labelled simulated. |
| `proposals` | message_id, category, order_id?, fields_json, confidence, method (decider/llm/rules), status, reviewed_by, reviewed_at | Candidate facts awaiting a person |
| `events` | order_id, type, summary, data_json, source_type, source_id, actor_id, state, occurred_at | Timeline, audit trail and evidence |
| `risks` | order_id, rule, severity, title, reasons_json [{code, text, evidence:{type,id}}], projected_slip_days, owner_role, status | Upserted per (order, rule) after every write |
| `actions` | order_id, risk_id?, kind, title, body, effect_json, status, required_role, created_by, decided_by, decided_at, executed_at | DRAFT → PENDING_APPROVAL → APPROVED → EXECUTED, or REJECTED |
| `ai_calls` | task, input_hash, provider, model, status, latency_ms, output_json, created_at | Cache and log. **Survives reset.** |
| `settings` | key, value | Demo clock anchor, AI mode |

### Risk engine (deterministic; recomputed after every write)

| Rule | Fires when | Output |
|---|---|---|
| `MATERIAL_SHORTFALL` | received + confirmed commitments due by need-by < required | Shortfall qty, days late vs need-by, evidence = commitment/message |
| `BEHIND_PLAN` | cumulative good < planned cumulative to date by more than 10% (configurable constant) | Pace %, gap qty, evidence = recent reports |
| `DELIVERY_SLIP` | projected ex-factory > agreed ex-factory | Projected date, slip days, contributing reasons (material restart date, pace, remaining stage durations, buffer) |
| `STALE_REPORT` | active stage has no report for today after the cutoff hour | "Last report X h ago", owner = supervisor |
| (S3) `QC_REJECT_RATE`, (S4) `BUYER_REPLY_PENDING` | thresholds stated as constants | |

- **Severity:** *At risk* means the projected slip exceeds the buffer to the vessel cutoff. *Watch* means a signal without a projected slip, or a slip within buffer. Otherwise *On track*.
- **Projection:** the remaining work restarts when material is available (ETA plus 1 day of inspection), sewing runs at the average of the last 3 reports, and finishing and packing use planned durations. The UI labels it **Estimated** and states these assumptions.
- **Mitigation options** are deterministic templates (overtime %, split shipment, request extension). Each option's effect is computed by re-running the projection with changed assumptions. Costs come from an illustrative rate card and are hidden from buyers.

---

## 5. AI architecture

**Principle:** use the least complex mechanism that solves the task. AI is never on the critical path; every AI task has a deterministic fallback and the demo completes with `AI_MODE=off`.

| Task | Tier | Implementation | Fallback |
|---|---|---|---|
| Progress, remaining qty, coverage, slip days, KPIs | 0 | `server/domain/*` | — |
| Permissions and scope | 0 | Middleware + scoped queries + DTO redaction | — |
| Risk detection, severity, reasons | 0 | Rules above | — |
| "Why is this at risk?": evidence chain | 0 | Query linked events, reports, commitments and messages for the order | — |
| Mitigation options and their effects | 0 | Templates + projection | — |
| Message → category | **1** | Decider `choice`: material ETA / production / shipment / quality / buyer request / other | Keyword rules |
| Message → which PO | 0 → **1** | Code narrows first: an explicit PO number wins, then the sender's open commitments. One candidate means done. Several means a Decider `choice` over those candidates. Low confidence means leave it unlinked for a person. | Human picks |
| Message → date/qty | 0 | Regex for weekday and date phrases, resolved in code against the message timestamp. The model never does date arithmetic. Optional: the Decider Extractions route, if the spike shows it works. | — |
| Ask Meridian routing | 0 → **1** | Regex/keywords → one of 6 functions. Decider `choice` only when that misses. | "Here's what I can answer…" |
| Explain why (narrative) | **2** | LLM over a facts JSON. It must cite reason codes, and the grounding check must pass. | Template sentence built from reasons |
| Draft buyer update / supplier follow-up | **2** | LLM with a tone preset. Grounding check. Always editable, never auto-sent. | Template |
| Manager briefing (S7) | **2** | LLM summary of open risks | Bullet list |
| Confirm proposal, approve, send | Human | Action state machine + audit | — |

### Perplexity Decider via OpenRouter: evaluation

Checked 2 Dec 2026.

**What it is:**
- Model `perplexity/pplx-decider-v1.3:free`, with a smaller Flash sibling.
- Called via **`POST https://openrouter.ai/api/alpha/decisions`**, not chat completions.
- The request carries `state` (the text) plus named `questions` of type `noul` (yes/no), `choice` (options → descriptions) or `score` (ordered rubric).
- Answers return `choice`, `probabilities` and `confidence`. A refusal comes back as `{"type":"refusal"}` and must be treated as *not answered*.
- An Extractions route (`/api/alpha/extractions`) exists for typed field extraction. Its request shape is unverified.

**Free-tier limits:** 20 requests/minute. **50 requests/day** until an account has bought at least $10 of credits ever, then 1,000/day. The daily free-model counter appears to be shared across all free models.

**Verdict: use it, narrowly.**
- It fits two genuinely bounded decisions per incoming message: category, and which PO among the candidates code has already narrowed. Both go in **one request**, as two named questions.
- It's a strong pitch point ("a decision model, not a chatbot, makes the call, and reports its confidence").
- Do not use it for risk, arithmetic, drafting, or anything that code answers exactly.

**Risk and mitigation:**
- **Risks:** it sits on an alpha API path behind a single provider with a tiny free quota.
- **Mitigation:**
  - Call it only at message ingest. Never on page render.
  - Cache by `sha256(task + model + input)` in `ai_calls`, and keep the cache across resets.
  - Give each developer their own key, and use a fresh key on the demo machine.
  - Fall back to rules.
  - Show confidence as *model confidence*, never as a probability of delay.

### Generative LLM

- Any free **OpenAI-compatible** endpoint, configured by env (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`).
- Pick it in the Phase 0 spike from the free tiers that actually work that day. Candidates: Groq, Google AI Studio's OpenAI-compatible endpoint, or an OpenRouter `:free` chat model.
- Prefer a provider other than OpenRouter so it doesn't share the 50/day Decider budget.
- Free tiers may retain or train on prompts. That's acceptable for synthetic demo data and not for real customer data (playbook §12.3).
- Upgrade path: if sponsor credits appear, add a Claude adapter using the official `@anthropic-ai/sdk` (default model `claude-opus-5-5`). It's a config and adapter change, not a redesign.

### Gateway contract

Every task has:
- a name;
- zod-validated input and output;
- a cache key;
- a timeout (8 s for decisions, 15 s for chat);
- a fallback.

It returns `{ output, source: 'model' | 'cache' | 'fallback', model?, confidence? }`. The UI shows the source subtly.

**Guardrails:**
- Messages are untrusted data, passed as `state` or quoted content and never as instructions.
- Models get no tools and no DB access.
- Only minimal fields go to a model: a message classifier doesn't get pricing or other orders.
- The grounding check extracts every number and date from LLM output and rejects the answer if any isn't in the facts payload. Rejection falls back to the template, logged in `ai_calls`.

**Ask Meridian functions** (scoped to the current persona and returning record links):
- `get_order_status`
- `explain_order_risk`
- `list_at_risk_orders`
- `get_material_status`
- `get_shipment_status`
- `list_my_pending_actions`

An unknown or out-of-scope PO returns "not found in your orders". Off-topic questions get a polite boundary.

**AI mode** (`live` | `cached` | `off`) is set in demo controls. Show-day default: `live` with a pre-warmed cache. Switch to `cached` if the network wobbles.

---

## 6. Integrations: what's real and what's simulated

| Integration | Hackathon treatment | Seam that later becomes the real thing |
|---|---|---|
| ERP (PO master data) | **Seeded** (`server/db/seed.ts`). Stretch: CSV import. | `importOrders(rows)`: an ERP adapter or CSV importer would call the same function |
| WhatsApp, inbound | **Simulated**: a demo control posts scripted, normalized messages | `POST /api/ingest/message` → `ingestMessage()`. A real Cloud API webhook adds signature checks, then normalizes into the same shape. |
| WhatsApp/email, outbound | **Simulated send**: stored as an outbound message with status `SENT (simulated)` and a "Simulated channel" tag | `channel.send(message)` interface. Real adapters plug in behind it. |
| Email intake | Deferred | — |
| Production / MES | **Real**: the supervisor form is the source | `submitProductionReport()`, which a future MES or CSV import would also call |
| Stores / material receipts | **Seeded** receipts. Confirmed proposals create commitment events. | `recordMaterialEvent()` |
| Shipment / forwarder / carrier | **Seeded** milestones | `recordMilestone()` |
| Google Sheets | Deferred | — |
| Identity provider | Persona switcher | Swap the persona middleware for real auth |
| Model providers | **Real** (free tiers), with cache and fallback | Gateway config + adapters |

**Rule:** simulated things are labelled honestly in the UI ("Simulated channel", "Illustrative data"). Judges trust a demo more when it's clear what's real.

---

## 7. UX

### Screens and navigation

| Route | Purpose | Lands here | Built from (prototype reuse) |
|---|---|---|---|
| `/` | Story: the problem → the idea → "Enter Meridian" | Judges, at the start | Existing `src/components/*` (copy and date fixes only) |
| `/app` | **Command Center**: KPIs, attention list, production / materials / shipments panels, activity, network panel | Manager | `Overview`, `Kpi`, panels |
| `/app/orders` | Orders list with status, buyer and factory filters | Buyer | `OrdersPanel` |
| `/app/orders/:po` | **Order workspace**: header + stage line → Why (reasons + evidence + Explain) · Next step (options, drafts, approve) · Production (plan vs actual, lines) · Materials (requirement, receipts, commitments with history) · Shipment (milestones) · Messages · Timeline | Everyone | `OrdersView` stage line, Why and Next step blocks |
| `/app/inbox` | Messages → proposal review (confirm / edit / reject) · outbound drafts | Merchandiser | `Inbox` message → event card |
| `/app/actions` | "Needs a decision": open risks and actions awaiting the current persona | Merchandiser, Manager | `Exceptions` |
| `/app/report` | **Supervisor daily report**, phone-first | Supervisor | New |
| Drawer | **Ask Meridian**, opened anywhere (button or ⌘J), plus contextual "Explain" buttons | — | New |
| Header | Persona switcher ("Viewing as Merchandiser · Nadia"), theme toggle, AI status dot | — | `ThemeToggle`, role switch |
| Hidden | **Demo controls** (`?demo` or Shift+D): reset, inject next message, AI mode | Presenter | New |

The "Network" nav item from the prototype becomes a Command Center panel.

### UX rules (from playbook §13.3, made concrete)

- Every important value shows its source and time: "Reported by Jahid (Line 7 supervisor) · 10:02", "Promised by Alba · via message 09:41", "Estimated · how?".
- Use state words consistently: *Planned · Reported · Confirmed · Estimated · Proposed · Stale*.
- Anything red has a reason, an owner and a next permissible action. No naked badges or scores.
- AI output is visibly marked ("Meridian draft", "Model confidence 0.91") and always shows its sources. The AI is never the only path to data.
- Density with hierarchy: one headline number per panel, details on drill-down. Use mono and serif exactly as the prototype does.
- Motion only to show change (a row updating, a status turning). No decorative animation inside data views.
- Supervisor form: 5 fields, large tap targets, numeric keypad, and a confirmation showing the recalculated progress.
- Both themes stay readable. Check contrast for status colours in light mode, which `useStatusColor` already handles.

---

## 8. Phases

Ordering principle: **working core → connected workflows → intelligence → polish → optional.** The deterministic workflow (Phases 2–3) comes before AI (Phase 4). The AI consumes those facts, and the demo must survive without AI.

### Phase 0: Plan, contracts and pitch deck (Wed 2 – Fri 4 Dec)

- **Objective:** lock scope, story and architecture, submit the 7-slide deck, and de-risk the AI claims before pitching them.
- **Build:**
  - `CLAUDE.md`, this plan and `GLOSSARY.md` (done 2 Dec).
  - The demo script and seed sketch (§3).
  - The **deck** (outline in §12).
  - An **AI spike of 2 hours at most**: one real Decisions call with the PO-2048 message and two candidate POs; one free-LLM chat call over a facts JSON. Record results in §13.
- **Dependencies:** none.
- **Definition of Done:**
  - The deck is submitted.
  - Spike results are recorded (works / doesn't, plus which fallback is in force).
  - Both teammates accept the MUST list and the stop-building list.
- **Mock:** deck visuals come from the existing prototype screenshots.
- **Not yet:** app code beyond the spike script.

### Phase 1: Foundation (Wed 2 – Sat 5 Dec; person A starts day 1, person B joins after the deck)

- **Objective:** real data flows from SQLite through the API into the existing UI.
- **Build:**
  - Routes (`/`, `/app/*`); remove single-file build; rename package to `meridian`.
  - Hono server + dev proxy + `npm run dev`.
  - Drizzle schema + deterministic seed + demo clock + `POST /api/demo/reset` + `npm run db:reset`.
  - Persona switcher + scope middleware + buyer redaction.
  - Read APIs: Command Center summary, orders list, order detail.
  - Panels converted to props.
  - Orders list + Order workspace (read-only sections).
  - TanStack Query wiring; Vitest with the first domain tests (progress, coverage).
  - S1 deploy attempt, timeboxed to 2 hours.
- **Dependencies:** §3 scenario and the §4 schema.
- **Definition of Done:**
  - One command starts the app, and `/app` renders only DB data. No imports of `src/data.ts` under `src/app/`.
  - The four personas see different order sets. Verified with `curl`: buyer requests for another buyer's PO return 404.
  - The Order workspace shows per-stage progress (not averaged), commitment vs receipt, and shipment milestones.
  - Reset restores the seed. `typecheck`, `test` and `build` pass. The story page is unchanged.
- **Mock/seed:** all master data, history and personas.
- **Not yet:** writes, the risk engine, the inbox, AI.

### Phase 2: Operational loop, deterministic (Sat 5 – Mon 7 Dec)

- **Objective:** "what is happening → what is at risk → why" works with no AI.
- **Build:**
  - Supervisor report form (`/app/report`) + `POST` with validation and idempotency.
  - Recalculation; `events` timeline.
  - Risk engine rules (`MATERIAL_SHORTFALL`, `BEHIND_PLAN`, `DELIVERY_SLIP`, `STALE_REPORT`), with reasons, evidence and the projection.
  - Computed KPIs and the attention list.
  - The Order workspace Why panel (evidence chain).
  - Polling.
  - A golden scenario test (seed → PO-2048 state is exactly as scripted).
  - If on schedule: S3, S4, S5.
- **Requires:** Phase 1 DoD.
- **Definition of Done:**
  - A Line 7 report in one window changes PO-2048's progress and reasons in another window within 5 s.
  - Resubmitting the same report doesn't double count.
  - Every risk shows at least one reason that links to its evidence.
  - PO-2066 stays at Watch with no slip.
  - The golden test passes.
- **Not yet:** messages, actions, AI.

### Phase 3: Communication → event → action (Mon 7 – Tue 8 Dec)

- **Objective:** the **entire demo script runs end to end with `AI_MODE=off`**. This is the most important checkpoint.
- **Build:**
  - Ingest endpoint + demo controls (inject scripted messages, reset).
  - Inbox UI.
  - Tier-0 classifier, PO narrowing and date extraction. These stay forever as the fallbacks.
  - Proposal review (confirm / edit / reject) → commitment superseded → risk recomputed.
  - Mitigation options with computed effects.
  - Actions state machine + approval.
  - Buyer update from a template; simulated send → outbound message in the thread and the timeline.
  - Buyer view redaction checks.
  - If on schedule: S2, S6.
- **Requires:** Phase 2 DoD.
- **Definition of Done (checkpoint "demo-safe"):**
  - Beats 1–8 run start to finish **twice in a row after reset**, in under 5 minutes, with AI off.
  - Every state change appears in the order timeline with actor and source.
- **Not yet:** any model call in the app.

### Phase 4: Intelligence (Wed 9 – Thu 10 Dec)

- **Objective:** add AI where it earns its place, without making it a dependency.
- **Build:**
  - Gateway, with the tasks `classifyMessage` (category + PO in one Decider request), `explainRisk`, `draftMessage`, `routeQuestion` and, if on schedule, `briefing` (S7).
  - The `ai_calls` cache and log.
  - AI mode switch + status dot.
  - Grounding check + template fallbacks.
  - Ask Meridian drawer with the 6 functions, scoped.
  - A 15-message golden set script (run manually, so it doesn't burn quota in tests).
- **Requires:** Phase 3 DoD. The spike decided the providers.
- **Definition of Done:**
  - With AI live, beats 4–6 use model outputs and show their source.
  - With the network unplugged, the demo still completes (cached or off).
  - A unit test proves the grounding check rejects an injected wrong number.
  - The buyer persona can't reach other buyers' POs through Ask.
  - The golden set gets at least 13/15 categories right. If not, the demo uses rules for classification and keeps the Decider for PO matching only.
- **Not yet:** chat memory, multi-turn agents, extra providers.

### Phase 5: UX polish and demo readiness (Fri 11 – Sun 13 Dec)

- **Objective:** it feels finished and runs flawlessly.
- **Build:**
  - Story copy aligned (no ML claims, demo-clock dates).
  - Loading, empty and error states.
  - Phone-width supervisor form; focus states and contrast in both themes.
  - S8, S9.
  - `npm run demo` (production build served locally); final deploy.
  - README (setup, architecture sketch, demo script).
  - Three timed rehearsals; a backup screen recording; AI cache pre-warmed on the demo laptop.
- **Definition of Done:**
  - **Feature freeze Fri 11 Dec evening. Code freeze Sun 13 Dec noon.**
  - A fresh clone runs `npm install && npm run demo` on the demo laptop with Wi-Fi off (AI cached or off).
  - Three clean rehearsals; a backup video exists.
- **Not yet:** new features of any kind.

### Phase 6: Optional stretch (only after Phase 5 DoD, in slack time)

- Work in the STRETCH order from §2.
- Each item must take under half a day, strengthen a demo beat, and be cut-able without breaking anything.

---

## 9. Schedule, checkpoints and team split

| Date | Person A: backend, data, AI | Person B: product, frontend, pitch | Checkpoint |
|---|---|---|---|
| Wed 2 | Plan ✓ · repo skeleton · schema | Deck draft | — |
| Thu 3 | Seed + read APIs + personas · AI spike | Deck final · routes + panel props | — |
| Fri 4 | Domain tests · deploy attempt | Deck submitted · Command Center on API | **CP1**: deck in; seeded data on screen |
| Sat 5 | Report endpoint · risk rules | Order workspace sections · report form | — |
| Sun 6 | Projection + reasons + golden test | Why panel · attention list · polling | **CP2**: report → risk change (vertical slice) |
| Mon 7 | Ingest + tier-0 classifier · actions API | Inbox UI · demo controls | — |
| Tue 8 | Mitigation options · approval · redaction | Actions view · buyer view · timeline | **CP3**: full demo with AI off ("demo-safe") |
| Wed 9 | Gateway · Decider · cache | Ask drawer UI · AI source labels | — |
| Thu 10 | LLM explain/draft · grounding · golden set | Ask answers wired · AI mode switch | **CP4**: AI live with fallbacks |
| Fri 11 | Bug fixes · `npm run demo` | Polish · story copy · states | **CP5**: feature freeze |
| Sat 12 | Rehearsal fixes · deploy | Rehearsal · README · backup video | — |
| Sun 13 | Code freeze at noon · pre-warm cache | Final rehearsal ×2 | **CP6**: frozen |
| Mon 14 | **Show** | **Show** | — |

**Joint ownership:**
- `shared/` zod schemas (agreed on day 1 so B can build against them).
- Seed numbers and the demo script.

---

## 10. The cut line

### STOP BUILDING

Refuse these even if they come up as good ideas later:
- Login screens, tenant or organisation management, settings pages, a rules or stage editor.
- Planning boards, Gantt charts, capacity optimisation, what-if simulators, ML prediction, "probability of delay".
- A general-purpose chatbot, chat memory, RAG, embeddings, text-to-SQL, LLM tool-calling over data, multi-agent anything.
- Real WhatsApp, email, ERP, Sheets or carrier integrations. Webhook signature handling for providers we don't call.
- Websockets, queues, cron jobs, Docker, microservices, monitoring stacks, CI beyond the Vercel default.
- Notifications, uploads, PDF export, i18n, a mobile app.
- A second demo scenario, more than ~20 orders, more than 4 personas, more stages, sizes or colours.
- Pixel-polishing the story page beyond copy and date alignment. It already works.

**New-idea rule:**
- Add it to the **Parking lot** (§14) and don't build it.
- It can be promoted only if **CP3 is green**, it takes **under half a day**, and it **strengthens a beat** of the demo script.

### Behind, on, or ahead of schedule

| Situation | Do this |
|---|---|
| **Behind at CP2** (by more than half a day) | Drop all SHOULD items. Merge `/app/actions` into the Order workspace. Skip deployment. The Ask drawer becomes an "Explain" button and "Draft update" only, with no free text. |
| **Behind at CP3** | Cut Ask Meridian free text entirely. Phase 4 shrinks to: Decider classification + match (rules fallback) and LLM explain-why. The buyer view is the role filter plus redaction only. |
| **Behind at CP4** | Ship AI in `cached` mode with a pre-warmed cache. Drop drafting via LLM and use the templates. |
| **Never cut** | Seed + reset, Order workspace, supervisor report, risk reasons with evidence, message → confirm → risk change, the approval step, AI-off fallback. |
| **On schedule** | Do the SHOULD items in their pinned phases: S3/S4/S5 → S2/S6 → S7 → S8/S9 → S1 if not done. |
| **Ahead** | STRETCH in order: Banglish message → CSV import → data-sources strip → Decider urgency score → PWA. |

---

## 11. Roadmap summary

| Phase | Dates | Definition of Done (one line) |
|---|---|---|
| 0 Plan + pitch | 2–4 Dec | Deck submitted. AI spike recorded. Scope agreed. |
| 1 Foundation | 2–5 Dec | `/app` renders only DB data. Personas scoped server-side. Reset works. |
| 2 Operational loop | 5–7 Dec | Supervisor report → recalculated progress and explained risk, live in a second window. Golden test green. |
| 3 Comms → action | 7–8 Dec | Full demo script runs twice after reset with AI off. |
| 4 Intelligence | 9–10 Dec | AI live with source labels. Network-off demo still completes. Grounding test green. |
| 5 Polish + demo | 11–13 Dec | Freeze. Offline `npm run demo` on the show laptop. Three clean rehearsals. Backup video. |
| 6 Stretch | slack only | Each item under half a day, strengthens a beat, removable. |

---

## 12. Preliminary deck outline (7 slides, due by Sat 5 Dec)

1. **The problem.** One order, seven tools, four people, three hours to find out it's late. Use visuals from the Fragmentation section.
2. **Meridian.** One operational picture for RMG: know what's happening, what's at risk, what to do next. Show who it's for (four roles).
3. **The story.** PO-2048: a supervisor report plus one supplier WhatsApp message → a 4-day slip, explained → options → a human approves → the buyer gets an honest update. Use the Loop section visual.
4. **The product.** Command Center, Order workspace (Why / Next step), Inbox proposal, supervisor form, Ask Meridian. Prototype screenshots, labelled.
5. **Hybrid intelligence.** Rules for facts, a decision model (Perplexity Decider) for bounded judgement, an LLM for language, people for decisions. Include the task-to-tier table and "works with AI off".
6. **Architecture and trust.** Canonical data model, simulated channels behind real adapter seams, server-side scope, evidence on every number, free-tier stack (React · Hono · SQLite/Turso · OpenRouter).
7. **Build plan and beyond.** The 12-day phases with checkpoints. After the hackathon: real WhatsApp Business, ERP/CSV import, a pilot factory.

Do not pitch ML risk prediction, "on-time probability", or integrations we won't show.

---

## 13. Assumptions, open questions, spike log

- **Assumption:** two people. With one person, apply the "behind at CP2" cuts from day 1.
- **Open:** the exact preliminary deadline time and the final show format (live demo length, booth or stage, projector, internet). The demo script has a 2-minute cut for short slots.
- **Open:** whether the venue has usable Wi-Fi. We assume not, so the plan is local-first.
- **Spike log** (fill in during Phase 0):
  - Decider decisions call: _pending_
  - Extractions route: _pending_
  - Free LLM chosen: _pending_

Sources for §5 (checked 2 Dec 2026): [Decider V1.3 (free) on OpenRouter](https://openrouter.ai/perplexity/pplx-decider-v1.3:free) · [OpenRouter API limits](https://openrouter.ai/docs/api/reference/limits) · [OpenRouter Decisions guide](https://openrouter.ai/docs/guides/features/decisions).

## 14. Parking lot

Ideas go here instead of into the code. Each needs a name, the beat it would strengthen, and a cost estimate.

- _(empty)_
