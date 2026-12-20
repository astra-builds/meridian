# Meridian

Meridian is disruption decision support for garment factories. When something disrupts an order it estimates the impact, shows which recorded delays contributed, compares the ways out and keeps the evidence behind the decision. At its core is an order-risk and decision desk for ready-made-garment (RMG) manufacturing. From floor reports, supplier promises and fabric arrivals it shows **which orders are at risk → why → what each way out costs → what a person decides**, then drafts the buyer email.

**Goal (13 Dec):** one garment company runs its own orders in Meridian, from new order to shipped. The seeded PO-2048 story stays **demo-safe**: it runs end to end with AI switched off. The phase plan is "The whole product" in `docs/PLAN.md`.

## Status

- **Current work:** the five build phases are done. Now: "Disruption decision support" in `docs/PLAN.md`.
- Dates (2026), from the Aethermind rulebook:
  - Build window: Fri 11 Dec 12:00 → Sun 20 Dec 23:59.
  - **Demo Day: Mon 21 Dec.** Code freeze 14:00. Slot: 8 min demo, 5 min business, 5 min Q&A.

## Competition rules that bind the repo

- Commits on at least 8 of the 10 build days, and each member who writes code pushes from their own GitHub account.
- Commit in small steps. Bulk-uploaded or pre-written backend or AI code disqualifies.
- The repo stays public under MIT. `README.md` lists every AI tool, outside API and open-source tool.
- Scoring: working product 35, business 30, AI integration 15, real problem and SDG 10, presentation 10.

## Product position

The factory pays; the merchandiser is the daily user. Build **one loop deep**: record → order health → at risk and why → compare options → a person decides → approved buyer email. The operational records are the foundation, so the analysis is never built on static data. Meridian sits beside the factory's existing tools.

## Read before working

- `docs/PLAN.md`: read it before starting, scoping or cutting any task. It holds the split-shipment rules, the four options, the permission table, the schedule and the demo script. It also has the architecture and risk rules.
- The Glossary at the end of `docs/PLAN.md`: read it before naming a table, type, route or piece of UI copy.
- Don't create plan, handoff or notes files. Changes of plan go into `docs/PLAN.md`.
- The Product & Architecture Playbook (outside the repo) is the long-term vision. Scope comes from this file and `docs/PLAN.md`.

## Scope: MUST, in build order

1. SQLite schema + deterministic seed (6 story orders + ~14 generated) + **Reset demo**.
2. Personas: Manager, Merchandiser, Operator. The permission table in `docs/PLAN.md` is enforced in the API.
3. Screens:
   - **Today**: orders at risk with reasons;
   - **Order**: stage progress, materials, shipment, timeline, why, options, decision, email draft;
   - **Materials**: required, promised, received, outstanding and risk across orders;
   - **Floor entry**.
4. Floor data: the operator enters it once. Impossible values are blocked, unusual ones need a reason, the effect is previewed, and a fix is a correction record with a reason.
5. Supplier promises and fabric arrivals recorded through forms, as separate append-only events.
6. Rules risk engine: `MATERIAL_SHORTFALL`, `BEHIND_PLAN`, `DELIVERY_SLIP`, `STALE_REPORT`. Each risk carries reasons, evidence links and projected slip.
7. Options engine: overtime, air everything, split shipment, next vessel, each against the booked sea shipment, with factory-entered rates and a break-even discount.
8. Decisions: manager chooses and approves an option; merchandiser approves the buyer email and copies it into their own mail client.
9. AI, four tasks only: explain the trade-offs between computed options, draft the opening and context of the buyer email, read a supplier's pasted note into the promise form, and read a photo of a delivery slip into the arrival form. Cached, with a template fallback, and switchable.
10. Demo controls: reset, set AI mode.
11. Routes: `/` is the existing story; `/app/*` is the product.

**Deferred.** The target is one convincing single-tenant story, so these stay out:
- a buyer login or view;
- messages, an inbox, email intake, WhatsApp, Bangla/Banglish support, voice notes (pasting one supplier note into one promise form is in, since 14 Dec; a photo of a delivery slip into the arrival form, Bangla included, since 15 Dec);
- chat, natural-language querying, text-to-SQL, RAG, agents, AI-written risk explanations;
- roll, lot, warehouse or stock allocation;
- serving several separate companies (multi-tenancy), ERP, Sheets or carrier integrations;
- queues, websockets, Docker, microservices;
- planning and scheduling optimisation, ML prediction, "on-time probability", ROI;
- size matrices, production tracked per colour, many-to-many containers;
- rule-editor screens, notifications, uploads (other than that slip photo), i18n, a mobile app.

New ideas go to the parking lot in `docs/PLAN.md`. There is no stretch work.

## Architecture (decided)

| Concern | Decision |
|---|---|
| Frontend | Keep Vite + React 19 + Tailwind 4 + framer-motion and the existing visual language. Add `react-router` and `@tanstack/react-query` (poll every 5 s, invalidate after writes). Drop `vite-plugin-singlefile`. |
| API | Hono in TypeScript. Locally it runs on `@hono/node-server`; deployed, it runs as a single Vercel function (`api/index.ts` → `server/index.ts`). The browser reads `/api/state` (its scoped records) and writes through `/api/commands`. |
| Database | SQLite via libSQL + Drizzle. The file lives at `data/meridian.db` (gitignored). Turso free tier when deployed. |
| Contracts | zod schemas in `shared/`, used by both server and client. AI outputs are validated with zod too. |
| Domain logic | Pure functions in `server/domain/`, used by both server and browser and unit-tested with Vitest. Nothing derived is stored. Route handlers stay thin. |
| Identity | Username and password (`server/auth/`), a week-long session in an HttpOnly cookie, and an `x-meridian` header on every write. The manager gives access. On the sample only, a signed-in manager may act as another person through `x-persona`. Tests name the person directly with `createApp(db, { identify })`; nothing else may. |
| UI reuse | `src/components/panels.tsx` components take data via props. The story passes `src/data.ts` fixtures; the app passes API data. |
| Show day | The deployed URL is a MUST and goes up early. `npm run demo` serves the production build from the Node API with local SQLite as the offline fallback. |
| Layout | `src/components/` (story) · `src/ui/` · `src/app/` · `src/api/` · `server/{db,domain,modules,ai}` · `shared/` |

## Domain invariants

1. Stage progress = accepted good quantity ÷ stage target. Show it per stage. Order progress is the set of stage bars, not an average.
2. A commitment (a supplier promise) and a receipt (stock in hand) are separate records.
3. Every number opens to show its source: a record, an entered figure (who, when) or a formula with its inputs.
4. Every risk has at least one reason, and each reason links to its evidence record.
5. Projections carry the label *Estimated*, show a range with a likely date, and state their assumptions.
6. Code computes every number, date, ranking and commitment. The model only phrases, with one exception: it may point at the words for a quantity or date in a note or slip. Code works out the date and quantity. For a note, code also checks the words are in it; for a slip it can check only the format, so the person compares it with the photo. The original words are saved, and nothing is recorded until a person saves.
7. Scope lives in the API query and DTO redaction. The UI and prompts only mirror it.
8. History is never overwritten: reports, material events, rates, conditions and events are append-only. A change is a new row that points at the old one. An order's plan is edited in place, and the event keeps the form it replaced.
9. "Now" comes from `server/domain/clock.ts`. The sample is anchored at Mon 21 Dec 2026, 09:41, frozen, and advances only on actions. A company's own records use the real date in Dhaka.
10. Simulated or assumed things carry an honest label in the UI ("Illustrative data").
11. Days are working days: Fridays and the holidays listed in Setup are off. Use `calendarOf(rows)`, never a fixed list.
12. Risks are computed from raw records and never edited by hand. A save and its recompute are one transaction, and a failed computation is shown as such, never as *On track*.
13. Overtime respects the set limit of 10 hours a day. It is an assumption the factory confirms, so no screen calls anything "legal".
14. Production is not tracked per colour, so no screen or email claims how many pieces of a colour are finished. Fabric in hand gives an **estimate** of what could be made; only a floor confirmation makes a quantity dispatchable.
15. An option with an unmet condition cannot be committed. Buyer agreement may be pending, and then the email is a request.
16. How much each recorded delay **contributed** is estimated by re-running the projection without it and without every combination of the others (`server/domain/causes.ts`). Figures are signed and never cut off at zero; a range shows only where delays overlap; shared days are never divided between people. It shows the factory's own delays too, and never says *caused*, *proof* or *liable*.

## AI strategy

- Code calculates, the model phrases, a person approves. There are four tasks: `explainOptions`, `draftBuyerEmail`, `readNote` and `readSlip`.
- **Reading a note:** the model returns each value with the words it came from (`server/domain/note.ts` checks them). Money is removed before the note is sent. With AI off, plain dates and quantities are read by code; the rest is left blank.
- **Reading a slip:** its own model (`LLM_VISION_MODEL`). The model copies words; `server/domain/slip.ts` makes the figure. The photo is not stored. Without a model the person types it.
- **Rankings are code.** "Lowest added freight or overtime cost" (next vessel excluded, its discount is unknown), "Whole order departs earliest", "Not possible" and "Conditional" are computed and tested without a model.
- **Explanations:** one short trade-off text per option id. Text with digits or ranking words is replaced by a template.
- **Buyer email:** code writes quantities, dates and the commitment or request paragraph. The model writes only the opening and context, with no digits. Costs, rates and FOB are never sent to the model or put in the email. One document for the buyer does name a cost: the request to share added freight, written by code and approved by the manager (`server/domain/costRequest.ts`).
- The LLM is any free OpenAI-compatible endpoint (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`). Call it only on an explicit click and cache every call in `ai_calls` by input hash; keep the cache when the demo resets.
- Every task returns `{output, source: model|cache|fallback}`. AI mode is `live`, `cached` or `off`, and the demo must pass in all three.
- Models receive the minimum fields and get no tools or DB access.

## Data strategy

- One scenario, seeded deterministically in `server/db/seed.ts`. Generated orders use a seeded RNG, and every date derives from the demo clock. The finished orders behind Analytics come from `server/db/past.ts`, added after the story so its figures never move.
- Reset (`POST /api/demo/reset`, manager only) restores the seed and the clock and keeps the AI cache.
- Every write goes through one function per record type (report, promise, arrival, rate, condition), so a later import or integration can call the same ones.
- Secrets live in `.env.local` (gitignored). `.env.example` lists every key.

## UX rules

- Every key value shows its source and time ("Reported by Jahid · 10:02", "Promised by Alba by phone, recorded by Nadia · 09:41").
- Use the state words *Planned · Reported · Confirmed · Estimated · Proposed · Stale*.
- Every red item shows a reason, an owner and the next permissible action.
- AI output is marked as such and shows its sources. Tables, filters and forms reach the same data without AI.
- Seven screens: Today, Orders, What if, Materials, Floor entry, Analytics, Setup. What if is always headed *Hypothetical* and saves nothing. Analytics counts records; it predicts nothing and ranks no line. Persona landings:
  - Manager → Today
  - Merchandiser → Today
  - Operator → Floor entry
- Motion signals change. Keep the existing themes, typography and brand tokens in `src/index.css`.

## Roadmap

- [x] **0 Plan + pitch** (to 5 Dec). Round 1 submitted; team confirmed as finalists.
- [x] **Story loop** (12–13 Dec). One seeded order runs from floor report to approved buyer email on the API.
- [x] **1 Every order works** (13–14 Dec)
- [x] **2 Your own data** (14–15 Dec)
- [x] **3 Close the loop** (15–16 Dec)
- [x] **4 Accounts and safety** (16–17 Dec)
- [x] **5 Harden and release** (17–19 Dec)

What is being built now is under "Disruption decision support" in `docs/PLAN.md`.

## Cut rules

- **Cut in this order:** the overtime option; then split shipment becomes estimate-only; then the AI explanation.
- Without industry confirmation by 18 Dec, split shipment leaves the pitch headline.
- **Never cut:** seed and reset, floor report, promise and arrival records, reasons with evidence, the option comparison, the approval step, the AI-off path.

## Working rules

- Work on the current phase's list. Finish its Done line before taking items from the next phase.
- After any change that touches a demo beat, run the demo script in `docs/PLAN.md` from a reset.
- The story page (`src/components/*`) keeps its design and animations. Its words follow the product's ("Contributing delays", "Cost to discuss with the buyer", "Can we take it?"), and `src/data.test.ts` holds its figures to what the product works out.
- Reach for the existing primitives (panels, `Chip`, `useStatusColor`, theme tokens) before writing new ones. Add a dependency only with a one-line reason in the commit message.
- Before calling work done, run `npm run check`. After a change to a screen or the API, also run `npm run e2e` (browser tests against the production build, with accessibility rules on every screen). GitHub runs both on every push.
- Two deployed databases: `meridian-live` (production, `.env.live`) and `meridian-db` (previews, `.env.turso`). Before merging a new migration to `main`, run `npm run db:migrate:live`; for previews, `db:migrate:remote`. `db:remote` reloads the preview sample and refuses on a company's own records. No command reloads the live one.
- Commits go on a branch per phase or feature and reach `main` by PR. Keys and the SQLite file stay out of git.

## Agent skills

- **Issues:** GitHub Issues on astra-builds/meridian, through the `gh` CLI. Pull requests are not a triage surface.
- **Triage labels:** `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.
- **Domain words:** the Glossary in `docs/PLAN.md` (there is no `GLOSSARY.md`). Record a decision that reverses an earlier one in the plan, and say what it reverses.
