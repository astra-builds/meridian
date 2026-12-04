# Meridian

Meridian is the operations coordination layer for garment manufacturing. It links each supplier message, floor report and date to the order it affects, shows which orders are at risk and why, and prepares mitigation options for a person to approve.

This repository holds the frontend mockup we submit for Aethermind 2026, Round 1. It has two parts: a scrolling story that follows one order (PO-2048), and a clickable Command Center. Everything runs in the browser on sample data. Under the hackathon rules, backend, database, API and AI code start on 11 December 2026 at 12:00, so none of it is in this repository yet.

Live mockup: https://meridian-bay-seven.vercel.app

## Try the demo

Open the site and scroll, or go straight to the Command Center at `/#command`.

The scenario: on Monday 14 December at 09:41, Rashid at Alba Fabrics writes "Sir, remaining fabric Thursday." That moves the last 4,000 m of shell fabric for PO-2048 from Tuesday to Thursday.

1. As **Merchandiser**, open the Inbox, press **Read with Meridian**, check the proposal and confirm it. PO-2048 turns At risk, with three reasons and a projected slip of four days, marked Estimated.
2. Open PO-2048, choose a mitigation option (overtime, split shipment or extension request) and send it to the manager.
3. Switch to **Manager** and approve it. The order shows who approved it and when, then "Executed (simulated)".
4. Switch to **Buyer** to see what Northgate Apparel sees: its own orders and the approved update, without internal notes or costs.

**Reset to 09:41** in the sidebar starts the scenario again.

## Run it locally

```bash
npm install
npm run dev
```

`npm run check` runs the typecheck and the production build.

## What is simulated

- All orders, messages and figures are sample data in `src/data.ts`, anchored to a demo clock of Mon 14 Dec 2026, 09:41, Dhaka. The clock moves on two minutes with each decision.
- **Read with Meridian** shows a prepared proposal. No model runs in this mockup.
- Approvals change state in the browser only. "Executed (simulated)" sends nothing to anyone.
- Each persona's view is filtered in `src/scenario.ts`. In the product this filtering belongs in the API query and the data returned to each role. The UI only mirrors it.

## AI use

We list every AI tool used for this submission, as rule 7.2 asks.

- **Code and copy:** Claude Code (Anthropic) helped edit this mockup and its interface text. It also wrote the pitch deck, the video script, and the code that renders the video and its soundtrack.
- **Pitch video voiceover:** generated with Kokoro-82M, an open-weight text-to-speech model (Apache 2.0), run locally through kokoro-js. The video carries an on-screen note that the voice is AI-generated.
- **Subtitle timing:** Whisper base.en, an open-weight speech recognition model (MIT), run locally through Transformers.js. It found when each word is spoken, so the subtitles and animations follow the voice.
- **Images and video:** we used no AI image or video generators. The product shots are captures of this mockup, and the motion graphics are rendered from code.
- **Music and sound effects:** synthesised in code with NumPy and SciPy. No AI music model and no recorded samples were used.

## Open-source tools

React, Vite, Tailwind CSS, Framer Motion and Fontsource (Instrument Serif, Inter Tight and JetBrains Mono, all under the SIL Open Font License). For the pitch video we also used Playwright, FFmpeg, kokoro-js, Transformers.js, NumPy, SciPy, pyloudnorm and Noto Serif Bengali (SIL Open Font License).

## Licence

MIT, see [LICENSE](LICENSE). The fonts keep their own licence, the SIL Open Font License 1.1.
