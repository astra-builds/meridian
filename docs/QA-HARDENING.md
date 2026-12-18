wh# QA Hardening & Release Readiness Log

## Overview

- **Repository:** Meridian
- **Branch:** `sadik` (branched from `origin/main` at `85fdcc4`)
- **Commits:** `732d15d` through `50ab7ab` (4 focused commits, plus uncommitted `.gitignore` cleanup)
- **Scope:** Phase 5 sign-off, Bangladesh Labour Act 2006 overtime-cap verification, security & integrity hardening from a critical QA audit, and regression test coverage.

---

## Commit Log

| Commit | Summary | Scope |
|---|---|---|
| `732d15d` | `Harden sign-in rate limits, session isolation and HTTP headers` | 7 files |
| `fb8ba2c` | `Validate backup contents and guard calendar day loops` | 3 files |
| `7e1ae88` | `Guard split confirmations, rebooking, floor reports and AI limits` | 10 files |
| `50ab7ab` | `Tick phase 5, cite Labour Act overtime cap and add hardening tests` | 7 files |
| *(uncommitted)* | Ignore `.agents/`, SQLite WAL/SHM/journal files, `.tsbuildinfo`, Playwright/coverage outputs | `.gitignore` |

---

## Changes Implemented

### 1. Authentication, Session Isolation & HTTP Security
- **Sign-in rate-limit & lockout DoS fix** (`server/auth/accounts.ts`, `server/auth/routes.ts`):
  - `signIn()` now purges expired rows and queries `sign_in_attempts` **before** inserting a new attempt row, and returns `429` immediately without inserting or running `scrypt` once `pair` (`5`), `username` (`20`), or `ip` (`30`) limits are reached in the 15-minute window. A single IP can no longer lock out an account globally or extend an active lockout by retrying.
- **Password-change rate limiting** (`server/auth/accounts.ts`, `server/auth/routes.ts`):
  - `changePassword()` / `POST /api/password` now enforces rate limits (`pw:<username>`, `pair: 5`, `username: 10`, `ip: 30` per 15-minute window), inserts failed attempts, clears `(pw:<username>, ip)` rows on success, and returns `429` when exceeded.
- **`scrypt` concurrency cap** (`server/auth/accounts.ts`):
  - Wrapped `derive()` in an in-process queue (`MAX_SCRYPT = 4`) to bound concurrent native `scrypt` memory usage.
- **Self-deletion guard under `x-persona` impersonation** (`server/modules/setup.ts`, `server/modules/outcome.ts`, `server/modules/commands.ts`, `server/index.ts`):
  - Passed the real signed-in `accountId` (`c.var.account.id`) into command `Context`. `removeSetup()` now checks both `persona.id` and `accountId`, and prevents removing the last `manager` persona.
- **HTTP headers, cache isolation & browser cleanup** (`server/index.ts`, `server/node.ts`, `src/app/Gate.tsx`, `src/app/Product.tsx`):
  - Added `Cache-Control: no-store` on all `/api/*` responses.
  - Added a JSON `413` handler for oversized request bodies.
  - Included `c.var.persona.id` in `/api/state?since=` version keys so cached snapshots never cross personas.
  - Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` on HTTP responses in `server/node.ts`.
  - Cleared `meridian-persona` from `sessionStorage` and removed cached `state` / `accounts` queries in React Query when signed out or receiving `401`.

### 2. Backup Validation & Calendar Loop Guards
- **Async gzip cap & strict restore validation** (`server/modules/backup.ts`):
  - Replaced synchronous `gunzipSync` (200 MB cap) with async `gunzip` capped at 25 MB, and capped `minutes` (`0` to `1,000,000,000`).
  - Strengthened `wrong()` in `restoreBackup()` to enforce finite numbers, valid ISO calendar dates (`2020`–`2099`) across all date columns, positive `orders.qty`, `orderStages.dailyPlan`, `orderStages.targetQty`, `orderColours.qty`, `materialRequirements.requiredQty` (when non-null), and `figures.value`, non-negative quantities on reports/materials/confirmations/departures, `downtimeMin <= 1440`, plain-object `events.data`, and strict Zod validation on `actions.effect` for `"option"` and `"buyer_email"` rows.
- **Calendar, stage-plan & decision guards** (`server/domain/calendar.ts`, `server/domain/plan.ts`, `server/domain/decision.ts`):
  - Guarded `addWorkingDays()` against non-finite offsets (`RangeError`) and `nextWorkingDay()` with a 3,660-step cap (`RangeError`).
  - Guarded `stageDays()` with `Math.max(1, daily)` to avoid division by zero.
  - Guarded `inputsChanged()` against missing or malformed `decision.effect.inputs`.

### 3. Split Shipment, Rebooking (`settle`), Floor Reports & AI Guards
- **Split confirmation re-validation & colour-key safety** (`server/domain/options.ts`, `server/domain/decision.ts`, `server/modules/commands.ts`):
  - `buildOptions()` (`split()`) now maps confirmations per colour and verifies each confirmed quantity against current `canMake` and total `packableByCutoff()`. If fabric corrections, packing changes, or added holidays invalidate a prior floor confirmation, `split` reverts to `conditional` (`estimate: true`).
  - `inputsChanged()` now marks an approved decision stale if its option is no longer `available` or `to_propose`.
  - `ready` in `commands.ts` validates submitted colour keys using exact `Set` membership instead of `.sort().join()`, preventing comma-in-colour key collisions.
- **Rebooking (`settle`) integrity** (`server/modules/fulfil.ts`, `src/app/DecisionPanel.tsx`):
  - Blocked `settle` with `409` on **both** `agreed: true` and `agreed: false` whenever `inputsChanged()` is true, and hid `<Settle>` in `DecisionPanel.tsx` when stale.
  - Capped non-`next_vessel` `settle` dates to at most 14 working days past the approved departure date.
  - Preserved the booked sea vessel (`mode`, `vessel`, `bookingCutoff`, `etd`) when settling `"Move the flight"` after the sea portion of a split has shipped (`departures.length === 1`), updating only `restQty` and `restBy`.
  - Enforced monotonically non-decreasing `plannedStart` dates across `cutting → sewing → finishing → packing` during `settle`.
- **Floor report, rate & AI resilience** (`shared/commands.ts`, `server/domain/report.ts`, `server/domain/health.ts`, `server/modules/commands.ts`, `server/ai/tasks.ts`):
  - Capped `ReportDraft` numeric fields (`finite`, `<= 10_000_000`) and `downtimeMin <= 1440`, and blocked correcting `packing` below already-shipped quantities.
  - Blocked inverted freight rates (`air_rate_per_kg < sea_rate_per_kg`).
  - Guarded `m.required > 0` division in `health.ts`.
  - Exempted exact `templateOpening()` text from `proseProblem()` in `commands.ts` so orders whose buyer or style contains digits or ranking words can still approve the template email.
  - Fixed empty/invalid `AI_DAILY_LIMIT` parsing and skipped LLM calls when `explainOptions()` receives an empty option list.

### 4. Documentation, Labour Act Verification & Repo Hygiene
- **Phase 5 completion** (`CLAUDE.md`): ticked Phase 5 (`Harden and release`) in the Roadmap and updated the Status line.
- **Bangladesh Labour Act 2006 overtime cap** (`server/domain/options.ts`, `server/db/scenario.ts`, `src/app/Options.tsx`, `README.md`, `docs/PLAN.md`): documented that `LEGAL_MAX_HOURS = 10` (8 h regular + 2 h overtime) matches §§ 100, 102 & 108 of the Bangladesh Labour Act 2006, and explicitly noted that weekly (60 h) and yearly-average (56 h) caps are not modelled.
- **Repository hygiene** (`.gitignore`): added `.agents/`, `*.db-wal`, `*.db-shm`, `*.sqlite-journal`, `*.sqlite-wal`, `*.sqlite-shm`, `*.tsbuildinfo`, `playwright-report/`, `test-results/`, and `coverage/`.

---

## Tests & Verification

- **Unit & API regression suite** (`server/qa-hardening.test.ts`):
  - Covers all 5 critical QA fixes (attacker IP lockout isolation, non-extending `429` lockouts, `/api/password` rate limiting, `x-persona` self-deletion block, corrupt/infinite-loop backup restore rejection, post-story backup round-trip, stale split confirmation invalidation, comma-in-colour key guard, `2099` `settle` rejection, `"Move the flight"` sea-vessel preservation, and monotonic stage starts on `settle`).
  - Covers `Cache-Control: no-store`, body-limit `413`, persona-isolated `/api/state`, AI error/injection fallbacks, and full `PO-2048` runs across `off`, `cached`, and `live` AI modes.
- **Browser E2E & accessibility suite** (`e2e/5-qa-hardening.e2e.ts`):
  - Verifies shared-browser sign-out cleanup (`sessionStorage`, `localStorage`, caches, IndexedDB, cookies), operator redaction, and stale-decision UI hiding.
- **`npm run check` (ran after all code edits):**
  - `tsc --noEmit`: 0 errors.
  - `vitest run`: **11/11 test files, 89/89 tests passed**.
  - `vite build`: succeeded in 2.67s.
- **Pending local run:** `npm run e2e` could not run inside the sandboxed shell because `HTTP_PROXY` intercepts Playwright's `localhost:8799` port check; run `npm run e2e` in a local terminal outside the proxy.

---

## Remaining Open Items

1. **Medium/High QA audit items (#6–#10, not yet patched):**
   - `correct_arrival` `+5%` compounding when `received >= required`, and `requiredQty` rounding to `0` on tiny per-piece values (`commands.ts`, `materials.ts`).
   - AI daily/minute quota TOCTOU race (`server/ai/tasks.ts`), `moved(o)` misclassifying equal `air_rate_per_kg === sea_rate_per_kg` as `"Move the flight"`, tiny `regular_hours` (`0.01`) yielding `1000x` overtime speed, and `proseProblem()` rejecting live LLM email openings when buyer/style names contain digits or ranking words.
   - Single `good: 0` sewing report setting projected completion to `null` / hiding the projected date range and disabling all four options (`health.ts`).
   - `BEHIND_PLAN` emitting empty evidence IDs when no floor report exists (`health.ts`), and `OrderFormPage.tsx` dropping coloured non-fabric materials or collapsing multi-supplier fabric entries on edit.
   - Unscoped `older` count in `/api/state` (`repo.ts`), unguarded `decodeURIComponent` in `src/app/Product.tsx`, demo clock overflowing past `24:00` after 430 sample writes (`clock.ts`), 75-year calendar iteration range, and unbounded overlapping `promise` commitments (`replaces: null`).
2. **Outside-the-code verification:**
   - Complete the merchandiser industry check (by 18 Dec) listed in `docs/PLAN.md`.
