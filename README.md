# Meridian

**Disruption decision support for garment factories.** When something disrupts an order, Meridian estimates the impact, shows which recorded delays contributed, compares the ways out, and keeps the evidence behind the decision. A person makes the decision.

It works beside an ERP and replaces none of it. No ERP connection is built: today records are typed in, pasted from a message or read from a photo.

This repository holds two things: a scrolling story that follows one order (PO-2048), and the product at `/app`, built during the window that opened on 11 December 2026 at 12:00. The product runs on an API and a database (SQLite locally, Turso when deployed).

Live: https://meridian-bay-seven.vercel.app. The story is open to everyone; the product at `/app` needs an account.

## Who it is for, and why

- **Users.** The merchandiser works in it daily, the manager decides, the floor operator reports.
- **Problem.** When a supplier slips or a factory loses output, someone has to work out quickly which orders would miss their vessel, what each way out would cost, and what can be shown to the buyer.
- **Other tools.** Garment ERPs and planning tools already plan and run factories, and some advertise what-if planning ([FastReactPlan](https://www.coatsdigital.com/en/manufacturer/fastreactplan/)) or air-shipment risk scores ([Efficient ERP](https://efficienterp.com/)). Meridian does not compete on planning. It links one event to its estimated effect, the recorded delays that contributed, the cost of each way out and an approved action. We have not used those products, so we make no claim about what they lack.

### What is not proven yet

- No factory has run its own orders in Meridian.
- The projection has not been compared with how real orders turned out.
- Whether buyers accept a request to share freight is unknown.
- The delivery-slip reader has been tried on three made-up printed slips only.
- Every order, rate and six-month history figure in the sample is illustrative. It is not real factory performance.

## Try the demo

Open `/app` and create the first account (it is the manager). On the sample data the manager can look through the other roles with the switcher at the top. Everything starts on Monday 21 December 2026 at 09:41.

1. As **Operator**, on Floor entry, type 18500 good pieces for Packing: it is blocked. Enter 1850 and save.
2. As **Merchandiser**, open Materials, pick the olive twill for PO-2048, paste this under "Paste what they sent" and read it: *Sir, sorry, a dye lot problem. The remaining olive will reach your store next Monday, not this Tuesday.* Check the date (28 December) and quantity, then save the promise. PO-2048 turns At risk with a projected slip of six working days.
3. Open PO-2048: the reasons, then four options against the booked vessel. Confirm the two packing and letter-of-credit conditions.
4. As **Operator**, on the same order, confirm the quantity ready by the cut-off (6250, 5750, 3500).
5. As **Manager**, approve the split shipment as a proposal to the buyer.
6. As **Merchandiser**, approve the buyer email and copy it. Before that, **Contributing delays** on the same page shows what the supplier and the floor each added, what evidence is missing, and an early notice for the buyer.
7. Record the buyer's reply. If they agreed, the order is rebooked to the new date and the risk clears.

If the 4,000 m of fabric arrives before that, record it as **Operator** and the decision is marked as no longer needed.

**Reset to 09:41** in the sidebar starts again.

Then something that has not happened: open **What if** as Manager, choose *Dhaka · Unit 3*, cut its output to 50% for 10 working days, and see which orders would miss their vessel and what to protect first. Nothing is saved.

## Run it locally

```bash
npm install
npm run dev
```

This starts the site on http://localhost:5173 and the API on port 8787, creating `data/meridian.db` on first run. `npm run check` runs the typecheck, the tests and the production build; `npm run e2e` runs the browser tests, including accessibility rules on every screen. `npm run demo` serves the built site and the API from one process, with no network needed. To also enable the local-only voice drawer, run `npm run voice` (requires Python 3.12 + `uv`, `uv sync --project voice --python 3.12`, and `GEMINI_API_KEY` or `LLM_*` in `.env.local`).

The demo's steps have saved model answers, so they work with no key and no network (`npm run ai:warm` renews them). To use a model live for the four AI tasks, copy `.env.example` to `.env.local` and fill in `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` (any OpenAI-compatible endpoint). Without them the app uses templates. Reading a photo of a delivery slip also needs `LLM_VISION_MODEL`, a model that accepts images.

To use your own records instead of the sample, switch to Manager, open **Setup** and start empty. The app then walks you through adding a factory, people and the first order.

## Accounts and backups

- Everyone signs in. The manager gives each person a username and a temporary password in **Setup**, and can take access away at once.
- The first account is created in the browser on a local run. On the public site it comes from `npm run account:live -- yourname` (`account:remote` for previews), which prints a temporary password. The same command lets a locked-out manager back in.
- **Setup** also downloads a full backup, puts one back, and exports the orders as a spreadsheet. Backups hold no passwords.

## How it works

```mermaid
flowchart LR
  M["Supplier's message"] --> A["AI points at the words"]
  F["Photo of a delivery slip"] --> A
  A --> C["Code checks them<br/>and works out the date"]
  C --> P{"A person checks<br/>and saves"}
  T["Typed on a form"] --> P
  P --> R[("Records<br/>added, never overwritten")]
  R --> D["Fixed code: projection, contributing<br/>delays, options, costs"]
  H["Hypothetical event"] -.-> D
  D --> S["Estimates, each with its working"]
  S --> Q{"A person decides"}
  Q --> R
  Q --> E["Text to copy and send"]
```

AI extracts and words. A person approves. Fixed code calculates. The dashed line is **What if**: it is never saved.


- Every write is one checked command (`shared/commands.ts`): validated, permitted and applied in one transaction. Records are added, not overwritten.
- Projection, risks, options and costs are computed from those records on every read (`server/domain/`). Nothing derived is stored, so it cannot go stale.
- Each persona receives only its own orders. The floor operator receives no money, decisions or emails.
- A model words the trade-offs and the email opening; for those it is sent no figures and its text is rejected if it contains any. It also reads a pasted supplier note: amounts of money are removed first, code checks that the words are in the note and works out the date and quantity they name, and a person saves it. The message is saved as it came. For a photo of a slip, code can check only the format, so the person compares it with the photo. A model changes no record and makes no calculation.

### Assumptions and limits

| Area | What it does and does not do |
|---|---|
| Projection | Cutting, sewing, finishing and packing, in that order. Washing, printing and embroidery are not modelled. Each order is projected by itself |
| Contributing delays | The working days an order would finish earlier without each recorded delay, and without every combination of them. A range shows where delays overlap. An estimate from recorded dates, not a ruling on cause or contract |
| What if | An output cut slows all four stages alike. Stopped lines slow sewing only |
| Buffer | Working days a whole order could stop, starting today, and still be projected to make its booked cut-off |
| Costs | Added freight or overtime only. Storage, bank charges and discounts are not counted. A total is a sum of separate estimates, not the best plan for a factory. A missing rate is shown as missing, never as zero |
| What to protect first | A simple rule: smallest buffer first. In 32 sample scenarios it missed as few orders as the best of every possible priority list; in 17 of them no order was missed either way. It does not look for the lowest cost, and it assumes output moves between orders without changeover loss |
| Can we take it? | Sewing capacity only |
| Working hours | 10 hours a day is a set limit, to be confirmed with the factory's compliance team. Weekly and yearly limits are not tracked |

## What is simulated

- All orders and figures are invented: the scenario is in `server/db/scenario.ts`, and six months of finished orders are in `server/db/past.ts`. How far a line's daily output swings around its plan follows real records (see Data credit). Freight rates, weights and prices are illustrative. PO-2066 has no rates on purpose, so a missing cost can be seen.
- Without a model configured, the trade-off text and the email opening are templates, and are labelled as such.
- Meridian sends nothing. An approved email is copied into the merchandiser's own mail client.

## AI use

We list every AI tool used for this submission, as rule 7.2 asks.

- **In the product:** Google Gemini 3.5 Flash-Lite (free tier, Google AI Studio API) words the option trade-offs and the opening of the buyer email, points at the quantity and date in a pasted supplier note, which code then checks, and reads a photo of a delivery slip; code turns what it copied into a figure, and a person compares it with the photo. The demo's saved answers came from NVIDIA Nemotron 3.5 Super VL (free tier, OpenRouter). Locally, an optional Pipecat voice drawer (`voice/`) uses Gemini Live native audio (or `faster-whisper` / Gemini STT + Silero VAD + OpenAI-compatible LLM + Gemini / Edge / Piper TTS fallback) to read money-stripped summaries and stage dry-run commands for click-only confirmation.
- **Code and copy:** Claude Code (Anthropic) helps write the product's code, tests and documents. It helped edit this mockup and its interface text. It also wrote the pitch deck, the video script, and the code that renders the video and its soundtrack.
- **Pitch video voiceover:** generated with Kokoro-82M, an open-weight text-to-speech model (Apache 2.0), run locally through kokoro-js.
- **Subtitle timing:** Whisper base.en, an open-weight speech recognition model (MIT), run locally through Transformers.js. It found when each word is spoken, so the subtitles and animations follow the voice.
- **Images and video:** the website, pitch video and pitch deck use no AI image or video generators. The photographs are real photos from Wikimedia Commons (see Photo credits), the product shots are captures of this mockup, and the motion graphics are rendered from code. The exception is a later product walkthrough video: its two sample photos of delivery slips were made with Magnific and are labelled on screen as AI-generated, and its voice is Kokoro-82M.
- **Music and sound effects:** synthesised in code with NumPy and SciPy. No AI music model and no recorded samples were used.

## Open-source tools

React, React Router, TanStack Query, Vite, Tailwind CSS, Framer Motion and Fontsource (Instrument Serif, Inter Tight and JetBrains Mono, all under the SIL Open Font License). The server uses Hono, Drizzle ORM, libSQL and zod, with Vitest, Playwright, axe-core, tsx and concurrently for development. The optional local voice sidecar uses Pipecat (`pipecat-ai`, `@pipecat-ai/client-js`, `@pipecat-ai/websocket-transport`), `faster-whisper`, Silero VAD, `google-genai`, `edge-tts`, Piper TTS, FastAPI, Uvicorn and httpx. For the pitch video we also used Playwright, FFmpeg, kokoro-js, Transformers.js, NumPy, SciPy, pyloudnorm and Noto Serif Bengali (SIL Open Font License).

## Data credit

"Productivity Prediction of Garment Employees" (2020), UCI Machine Learning Repository, https://doi.org/10.24432/C51S6D, licensed CC BY 4.0. We used the spread of actual against targeted productivity on its 691 sewing-team days, and the effect of a style change, to shape the sample's past orders. No row of the dataset is in this repository.

## Photo credits

The website, pitch video and pitch deck use real photographs from Wikimedia Commons. We cropped and colour-graded each one; nothing else was changed. The people pictured are not connected to Meridian. Each adapted photo keeps the licence of its original.

| Photo | Author | Licence | Used in |
|---|---|---|---|
| [Remi Holdings LEED certified factories in Bangladesh](https://commons.wikimedia.org/wiki/File:Remi_Holdings_LEED_certified_factories_in_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website and its link preview, video, deck |
| [Automatic Cutting Machine](https://commons.wikimedia.org/wiki/File:Automatic_Cutting_Machine.JPG) | Fahad Faisal | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Website |
| [RMG Bangladesh](https://commons.wikimedia.org/wiki/File:RMG_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website, video, deck |
| [T-Shirt Iron Section](https://commons.wikimedia.org/wiki/File:T-Shirt_Iron_Section.JPG) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website |
| [T-Shirt Quality Checking in a RMG factory of Bangladesh](https://commons.wikimedia.org/wiki/File:T-Shirt_Quality_Checking_in_a_RMG_factory_of_Bangladesh.JPG) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website |
| [Working conditions of Garment workers in Bangladesh](https://commons.wikimedia.org/wiki/File:Working_conditions_of_Garment_workers_in_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Deck |
| [Garment factory in Bangladesh Women working](https://commons.wikimedia.org/wiki/File:Garment_factory_in_Bangladesh_Women_working.jpg) | Tareq Salahuddin | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Deck |
| [Rolls of fabric of multiple colors](https://commons.wikimedia.org/wiki/File:Rolls_of_fabric_of_multiple_colors_(181099191).jpg) | Daniel Aufgang | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Video, deck |
| [Clothing store interior Son Moro Cala Millor](https://commons.wikimedia.org/wiki/File:Clothing_store_interior_Son_Moro_Cala_Millor.jpg) | Steffen Mokosch | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |
| [Stacking Intermodal container in Port of Chittagong (04)](https://commons.wikimedia.org/wiki/File:Stacking_Intermodal_container_in_Port_of_Chittagong_(04).jpg) | Roy Upam | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |
| [Dawn at Dhaka City](https://commons.wikimedia.org/wiki/File:Dawn_at_Dhaka_City.jpg) | S.M.M. Musabbir Uddin | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Video |
| [B-HUP Boeing 747-467F(ER) Cathay Pacific Cargo Head On](https://commons.wikimedia.org/wiki/File:B-HUP_Boeing_747-467F(ER)_Cathay_Pacific_Cargo_Head_On_(8305284839).jpg) | Faisal Akram | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | Video |
| [A standard garments factory in Chattogram, Bangladesh](https://commons.wikimedia.org/wiki/File:A_standard_garments_factory_in_Chattogram,_Bangladesh.jpg) | সানন্দ বিশ্বাস | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video |

The industry figures on the website come from Export Promotion Bureau data via The Financial Express (Jul 2025), the BGMEA active-factory count via bdnews24 (Feb 2026) and BGMEA worker data via Fibre2Fashion (Jun 2024). They are cited on the page.

## Licence

MIT, see [LICENSE](LICENSE), for the code. The fonts keep their own licence, the SIL Open Font License 1.1. The photographs in `public/photos` and `public/og.jpg` are not under MIT: each keeps the licence listed under Photo credits.
