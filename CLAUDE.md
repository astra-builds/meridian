# Meridian

Meridian is an AI-assisted operations coordination layer for ready-made-garment (RMG) manufacturing. It connects orders, production, materials and suppliers, messages, and shipments, so each role sees **what is happening → what is at risk → why → what should happen next**. A person approves anything consequential.

**Hackathon goal:** the smallest coherent version that makes that loop feel real. One scripted story (PO-2048), on seeded data, that is **demo-safe**: it runs end to end with AI switched off, and AI makes it better when switched on.

## Status

- **Current phase: 1 — Foundation** (build window opened Fri 11 Dec 12:00).
- When a phase's Done line holds, tick it in the Roadmap below and move this line forward.
- Dates (2026), from the Aethermind rulebook:
  - Build window: Fri 11 Dec 12:00 → Sun 20 Dec 23:59.
  - Feature freeze: Sat 19 Dec.
  - **Demo Day: Mon 21 Dec.** Code freeze 14:00. Slot: 8 min demo, 5 min business, 5 min Q&A.

## Competition rules that bind the repo

- Commits on at least 8 of the 10 build days, and each member who writes code pushes from their own GitHub account.
- Commit in small steps. Bulk-uploaded or pre-written backend or AI code disqualifies.
- The repo stays public under MIT. `README.md` lists every AI tool, outside API and open-source tool.
- Scoring: working product 35, business 30, AI integration 15, real problem and SDG 10, presentation 10.

## Product position

The factory pays; the merchandiser is the daily user. Build **one loop deep**: floor numbers + supplier message → affected order → at risk and why → options → a person decides → the buyer gets the approved update. Meridian sits beside the factory's existing tools. Other areas are read views or named roadmap.

## Read before working

- `docs/PLAN.md` (read its **12 Dec revision** block first): read it before starting, scoping or cutting any task. Key sections:
  - §3 demo script and seed scenario
  - §4 architecture and data model
  - §5 AI design
  - §8 phase details
  - §10 cut rules
  - §14 parking lot
- `GLOSSARY.md`: read it before naming a table, type, route or piece of UI copy.
- The Product & Architecture Playbook (outside the repo) is the long-term vision. Scope comes from this file and `docs/PLAN.md`.

## Scope: MUST, in build order

1. SQLite schema + deterministic seed (6 story orders + ~14 generated) + **Reset demo**.
2. Personas: Manager, Merchandiser, Operator, Buyer. Scope is enforced in API queries; buyer responses are redacted.
3. Command Center: computed KPIs, attention list (risks with reasons), production / materials / shipments panels, activity feed.
4. Orders list + **Order workspace**:
   - per-stage progress and plan vs actual;
   - materials (commitment vs receipt);
   - shipment milestones;
   - messages and timeline;
   - a Why panel and a Next step panel.
5. Floor data: the operator (whoever already compiles the daily production sheet) enters it once. Impossible values are blocked, unusual ones need a reason, the effect is previewed, and a fix is a correction record.
6. Rules risk engine: `MATERIAL_SHORTFALL`, `BEHIND_PLAN`, `DELIVERY_SLIP`, `STALE_REPORT`. Each risk carries reasons, evidence links and projected slip.
7. Inbox: "Add an update" (a person pastes a Bangla/Banglish message or a call note and picks who it came from) → classify, match PO, extract → a person confirms → commitment changes → risk recomputes. No PO is pre-selected when several are candidates, and a confirmed match can be reversed.
8. Actions: mitigation options with computed effects, buyer update draft, approve, simulated send, audit trail.
9. AI gateway:
   - the Decider classifies messages and matches POs;
   - an LLM explains risks and drafts messages;
   - results are cached, every task has a fallback, and AI mode can be switched.
10. Ask Meridian drawer: suggested questions over six fixed, scoped read functions with cited answers. Free text comes only after everything else is green.
11. Demo controls: reset, set AI mode.
12. Routes: `/` is the existing story; `/app/*` is the product.

SHOULD and STRETCH items are listed in `docs/PLAN.md` §2. Each is pinned to a phase and gets built only when that phase is on schedule.

**Deferred.** The target is one convincing single-tenant story, so these stay out:
- multi-tenancy and real auth;
- real WhatsApp, email, ERP, Sheets or carrier integrations;
- queues, websockets, Docker, microservices;
- RAG, embeddings, chat memory, autonomous agents, text-to-SQL, LLM tool-calling over data;
- planning and scheduling optimisation, ML prediction, "on-time probability";
- size matrices (fabric **is** tracked per colour), split POs, many-to-many containers;
- settings, admin, rule-editor screens;
- notifications, uploads, i18n, voice notes, a mobile app.

New ideas go to the `docs/PLAN.md` §14 parking lot. Promote one only when checkpoint CP3 is green, it costs under half a day, and it strengthens a beat of the demo script.

## Architecture (decided)

| Concern | Decision |
|---|---|
| Frontend | Keep Vite + React 19 + Tailwind 4 + framer-motion and the existing visual language. Add `react-router` and `@tanstack/react-query` (poll every 5 s, invalidate after writes). Drop `vite-plugin-singlefile`. |
| API | Hono in TypeScript. Locally it runs on `@hono/node-server`; deployed, it runs as a single Vercel function (`api/[[...route]].ts` → `server/index.ts`). |
| Database | SQLite via libSQL + Drizzle. The file lives at `data/meridian.db` (gitignored). Turso free tier when deployed. |
| Contracts | zod schemas in `shared/`, used by both server and client. AI outputs are validated with zod too. |
| Domain logic | Pure functions in `server/domain/` (clock, progress, materials, projection, risk, mitigations, permissions), unit-tested with Vitest. Route handlers stay thin. |
| Identity | A persona cookie set by the header switcher. Middleware resolves the persona to a role and a scope. |
| UI reuse | `src/components/panels.tsx` components take data via props. The story passes `src/data.ts` fixtures; the app passes API data. |
| Show day | The deployed URL is a MUST and goes up early. `npm run demo` serves the production build from the Node API with local SQLite as the offline fallback. |
| Layout | `src/components/` (story) · `src/ui/` · `src/app/` · `src/api/` · `server/{db,domain,modules,ai}` · `shared/` (full tree in PLAN §4) |

## Domain invariants

1. Stage progress = accepted good quantity ÷ stage target. Show it per stage. Order progress is the set of stage bars, not an average.
2. A commitment (a supplier promise) and a receipt (stock in hand) are separate records.
3. A message is **evidence**. It changes operational state only through a proposal that a person confirms.
4. Every risk has at least one reason, and each reason links to its evidence record.
5. Projections carry the label *Estimated*, show a range with a likely date, and state their assumptions.
6. Code computes every number and date. Models classify, choose and phrase facts they're given.
7. Scope lives in the API query and DTO redaction. The UI and prompts only mirror it.
8. History is append-only: production reports, material events and events. A correction is a new record that points at the old one.
9. "Now" comes from `server/domain/clock.ts`. The demo clock is anchored at Mon 21 Dec 2026, 09:41. It is frozen and advances only on actions.
10. Simulated parts carry an honest label in the UI ("Simulated channel", "Illustrative data").
11. Days are working days: Fridays and listed holidays (16 Dec) are off.
12. Risks are computed from raw records and never edited by hand. A save and its recompute are one transaction, and a failed computation is shown as such, never as *On track*.
13. Mitigation options respect the legal working-hours cap.
14. Meridian never reads anyone's WhatsApp. A message gets in only when a person adds it, and the UI says who added it. No unofficial tools that log in to a personal account.

## AI strategy

- Use tiers:
  - **Tier 0, code**: facts, rules, permissions, projections, mitigation effects.
  - **Tier 1, Decider**: bounded choices.
  - **Tier 2, LLM**: language.
  - **People**: approvals.
  - Task-by-task table: PLAN §5.
- The Decider is `perplexity/pplx-decider-v1.3:free` via OpenRouter `POST /api/alpha/decisions`. Make **one request per incoming message**, with two named `choice` questions: the category, and the PO among the candidates code has already narrowed. A refusal counts as unanswered and triggers the fallback.
- The free quota is 20 requests/minute and 50/day, so:
  - call models only at ingest or on an explicit click;
  - cache every call in `ai_calls` by input hash;
  - keep the cache when the demo resets.
- The LLM is any free OpenAI-compatible endpoint (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`), chosen by a spike before Phase 4. Its answers must cite reason codes and pass the **grounding check**: every number and date in the output must appear in the facts payload, or the template is used instead.
- Rule-based text shows at once; model text replaces it when ready. The warmed cache is committed as a fixture the seed loads.
- Buyer drafts are built from structured facts, never from raw message text.
- Every task returns `{output, source: model|cache|fallback}`. AI mode is `live`, `cached` or `off`, and the demo must pass in all three.
- Message text is untrusted data. Models receive the minimum fields and get no tools or DB access.

## Data strategy

- One scenario, seeded deterministically in `server/db/seed.ts`. Generated orders use a seeded RNG, and every date derives from the demo clock.
- Reset (`POST /api/demo/reset`) restores the seed and the clock and keeps the AI cache.
- Simulated integrations call the same functions a real adapter would: `ingestMessage()`, `submitProductionReport()`, `channel.send()`, `importOrders()`. The PLAN §6 table lists what is real vs simulated.
- Secrets live in `.env.local` (gitignored). `.env.example` lists every key.

## UX rules

- Every key value shows its source and time ("Reported by Jahid · 10:02", "Promised by Alba via message · 09:41").
- Use the state words *Planned · Reported · Confirmed · Estimated · Proposed · Stale*.
- Every red item shows a reason, an owner and the next permissible action.
- AI output is marked as such and shows its sources. Tables, filters and forms reach the same data without AI.
- Five views plus the Ask drawer (PLAN §7). Persona landings:
  - Manager → Command Center
  - Merchandiser → Actions / Inbox
  - Operator → Floor data
  - Buyer → Orders
- Motion signals change. Keep the existing themes, typography and brand tokens in `src/index.css`.

## Roadmap

- [x] **0 Plan + pitch** (to 5 Dec). Round 1 submitted; team confirmed as finalists.
- [ ] **1 Foundation** (12–13 Dec). Done when a deployed URL serves DB data only, buyers get 404 on other buyers' POs, reset works, and typecheck, test and build all pass.
- [ ] **2 Operational loop** (14–15 Dec). Done when:
  - a floor report updates progress and explained risk in a second window within 5 s;
  - resubmitting the same report doesn't double count, and an impossible value is rejected;
  - PO-2066 stays Watch;
  - rule tests that don't depend on the seed are green.
- [ ] **3 Comms → action** (16–17 Dec, **demo-safe**). Done when the full demo script runs twice after reset with `AI_MODE=off`, in under 8 minutes.
- [ ] **4 Intelligence** (18 Dec). Done when:
  - AI outputs appear with source labels;
  - the demo completes with the network off;
  - the grounding test is green;
  - Ask respects scope.
- [ ] **5 Polish + demo** (19–20 Dec). Done when features are frozen, three rehearsals are clean, and a backup video exists.
- [ ] **6 Stretch** (slack only). Free-text Ask first. Each item takes under half a day and can be removed.

## Cut rules

- **Behind at CP2:** drop SHOULD items, fold Actions into the Order workspace, and reduce Ask to Explain + Draft.
- **Behind at CP3:** drop free-text Ask, and limit AI to Decider classify/match plus the LLM explanation.
- **Behind at CP4:** run AI in `cached` mode and use templates for drafts.
- **Never cut:** seed and reset, Order workspace, floor report, reasons with evidence, message → confirm → risk change, the approval step, the AI-off path.

## Working rules

- Work on the current phase's list. Finish its Done line before taking items from the next phase.
- After any change that touches a demo beat, run the scripted demo (PLAN §3) from a reset.
- The story page (`src/components/*`) gets copy, date and routing changes only.
- Reach for the existing primitives (panels, `Chip`, `useStatusColor`, theme tokens) before writing new ones. Add a dependency only with a one-line reason in the commit message.
- Before calling work done, typecheck (`npx tsc --noEmit`), test, and build.
- Commits go on a branch per phase or feature and reach `main` by PR. Keys and the SQLite file stay out of git.

## Agent skills

### Issue tracker

GitHub Issues on astra-builds/meridian, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.
