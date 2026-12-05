# Meridian

Meridian is the operations coordination layer for garment manufacturing. It links each supplier message, floor report and date to the order it affects, shows which orders are at risk and why, and prepares mitigation options for a person to approve.

This repository holds the frontend mockup we submit for Aethermind 2026, Round 1. It has two parts: a scrolling story that follows one order (PO-2048), and a clickable Command Center. Everything runs in the browser on sample data. Under the hackathon rules, backend, database, API and AI code start on 11 December 2026 at 12:00, so none of it is in this repository yet.

Live mockup: https://meridian-bay-seven.vercel.app

## Try the demo

Open the site and scroll, or go straight to the Command Center at `/#command`.

The scenario: on Monday 14 December at 09:41, Rashid at Alba Fabrics writes "Sir, remaining fabric Thursday." That moves the last 4,000 m of shell fabric for PO-2048 from Tuesday to Thursday.

1. As **Merchandiser**, the Overview opens on what needs you today, most urgent first. Open the Inbox, press **Read with Meridian**, check the proposal and confirm it. PO-2048 turns At risk, with three reasons and a projected slip of four days, marked Estimated.
2. Open PO-2048, choose a mitigation option (overtime, split shipment or extension request) and send it to the manager. The Orders list filters by status, searches by PO, buyer or style, and shows days left to each ex-factory date.
3. Switch to **Manager**, where the approval now heads the list, and approve it. The order shows who approved it and when, then "Executed (simulated)".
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
- **Pitch video voiceover:** generated with Kokoro-82M, an open-weight text-to-speech model (Apache 2.0), run locally through kokoro-js.
- **Subtitle timing:** Whisper base.en, an open-weight speech recognition model (MIT), run locally through Transformers.js. It found when each word is spoken, so the subtitles and animations follow the voice.
- **Images and video:** we used no AI image or video generators. The photographs are real photos from Wikimedia Commons (see Photo credits), the team portraits are our own photos, the product shots are captures of this mockup, and the motion graphics are rendered from code.
- **Music and sound effects:** synthesised in code with NumPy and SciPy. No AI music model and no recorded samples were used.

## Open-source tools

React, Vite, Tailwind CSS, Framer Motion and Fontsource (Instrument Serif, Inter Tight and JetBrains Mono, all under the SIL Open Font License). For the pitch video we also used Playwright, FFmpeg, kokoro-js, Transformers.js, NumPy, SciPy, pyloudnorm and Noto Serif Bengali (SIL Open Font License).

## Photo credits

The website, pitch video and pitch deck use real photographs from Wikimedia Commons. We cropped and colour-graded each one; nothing else was changed. The people pictured are not connected to Meridian. Each adapted photo keeps the licence of its original. The team portraits in the pitch video and deck are our own photos.

| Photo | Author | Licence | Used in |
|---|---|---|---|
| [Remi Holdings LEED certified factories in Bangladesh](https://commons.wikimedia.org/wiki/File:Remi_Holdings_LEED_certified_factories_in_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website and its link preview, video, deck |
| [Automatic Cutting Machine](https://commons.wikimedia.org/wiki/File:Automatic_Cutting_Machine.JPG) | Fahad Faisal | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Website, video, deck |
| [RMG Bangladesh](https://commons.wikimedia.org/wiki/File:RMG_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website, video, deck |
| [Blazer production in Bangladesh](https://commons.wikimedia.org/wiki/File:Blazer_production_in_Bangladesh.JPG) | Fahad Faisal | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Video, deck |
| [T-Shirt Iron Section](https://commons.wikimedia.org/wiki/File:T-Shirt_Iron_Section.JPG) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website, video, deck |
| [T-Shirt Quality Checking in a RMG factory of Bangladesh](https://commons.wikimedia.org/wiki/File:T-Shirt_Quality_Checking_in_a_RMG_factory_of_Bangladesh.JPG) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Website, video |
| [Working conditions of Garment workers in Bangladesh](https://commons.wikimedia.org/wiki/File:Working_conditions_of_Garment_workers_in_Bangladesh.jpg) | Fahad Faisal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |
| [Garment factory in Bangladesh Women working](https://commons.wikimedia.org/wiki/File:Garment_factory_in_Bangladesh_Women_working.jpg) | Tareq Salahuddin | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Video, deck |
| [Rolls of fabric of multiple colors](https://commons.wikimedia.org/wiki/File:Rolls_of_fabric_of_multiple_colors_(181099191).jpg) | Daniel Aufgang | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Video, deck |
| [Clothing store interior Son Moro Cala Millor](https://commons.wikimedia.org/wiki/File:Clothing_store_interior_Son_Moro_Cala_Millor.jpg) | Steffen Mokosch | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |
| [Stacking Intermodal container in Port of Chittagong (04)](https://commons.wikimedia.org/wiki/File:Stacking_Intermodal_container_in_Port_of_Chittagong_(04).jpg) | Roy Upam | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |
| [Dawn at Dhaka City](https://commons.wikimedia.org/wiki/File:Dawn_at_Dhaka_City.jpg) | S.M.M. Musabbir Uddin | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Video, deck |
| [B-HUP Boeing 747-467F(ER) Cathay Pacific Cargo Head On](https://commons.wikimedia.org/wiki/File:B-HUP_Boeing_747-467F(ER)_Cathay_Pacific_Cargo_Head_On_(8305284839).jpg) | Faisal Akram | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | Video, deck |
| [A standard garments factory in Chattogram, Bangladesh](https://commons.wikimedia.org/wiki/File:A_standard_garments_factory_in_Chattogram,_Bangladesh.jpg) | সানন্দ বিশ্বাস | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Video, deck |

The industry figures on the website come from Export Promotion Bureau data via The Financial Express (Jul 2025), the BGMEA active-factory count via bdnews24 (Feb 2026) and BGMEA worker data via Fibre2Fashion (Jun 2024). They are cited on the page.

## Licence

MIT, see [LICENSE](LICENSE), for the code. The fonts keep their own licence, the SIL Open Font License 1.1. The photographs in `public/photos` and `public/og.jpg` are not under MIT: each keeps the licence listed under Photo credits.
