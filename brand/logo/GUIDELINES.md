# Meridian — Logo Guidelines (compact)

## 1. The logo
- **Idea**: Meridian's own hero animation already tells this story — scattered operational signals (orders, messages, production, shipments) settle onto one vertical line. The logo is that idea distilled: an **M** sliced clean by its own reference line.
- **Primary mark — "Meridian M"**: `concepts/concept-b-symbol.svg`. A geometric M monogram with one thin vector-cut channel through its valley (a true hole via `fill-rule="evenodd"`, not a painted overlay — it works on any background).
- **Secondary mark — "The Settling Line"**: `concepts/concept-a-symbol.svg`. A quieter companion for loaders, section breaks, dividers — never a standalone app icon.
- **Versions, both marks**: symbol-only · horizontal lockup (symbol + wordmark) · stacked lockup. Wordmark letterforms are real outlines extracted from Instrument Serif Italic (the product's own display face) — never live `<text>`.
- **Files**: `exports/*.svg` for screens at any size · `exports/*-<size>.png` for fixed-size raster needs · `exports/favicon.ico`, `exports/site.webmanifest`, `exports/head-snippet.html` for the web app's `<head>`.

## 2. Clear space
Keep a clear zone of **1 unit** on all sides, where 1 unit = the width of the M's own stroke (the thickness of its vertical strokes). The zone scales with the logo — never a fixed pixel distance. On the horizontal lockup, the same unit sets the gap between the symbol and the wordmark.

## 3. Minimum size
| Version | Screen |
|---|---|
| Horizontal lockup | 120 px wide |
| Primary symbol (Meridian M) | 24 px (use `meridian-mark-favicon.svg` / the bundled favicon set below 24 px — it has a bolder, simplified cut built for that scale) |
| Secondary symbol (Settling Line) | 48 px — it's an accent mark, not an icon; don't push it smaller |

## 4. Colour
| Name | Role | HEX |
|---|---|---|
| Ink | Mark on light surfaces, default body text | `#0f0e0c` |
| Ivory | Mark on dark surfaces, default page background | `#f1ece1` |
| Amber | Signature accent — special placements only (splash screens, the favicon-in-colour, a highlighted cut) | `#e07a2b` |

These are the exact tokens already in `src/index.css` (`--color-ink`, `--color-ivory`, `--color-amber`) — the logo uses the product's own palette, nothing new.

**Approved pairs**: Ink mark on Ivory (default) · Ivory mark on Ink (dark/reversed) · Amber mark on Ink (the app-icon tile, splash moments) · pure black / pure white one-colour versions for contexts that can't hold brand colour (engraving, single-colour print, fax-era PDF stacks). Never place the Ink mark on a busy photo — use the Ink-tile `app-icon` version instead.

## 5. Typography
- **Display / wordmark**: Instrument Serif, italic only — same Google Fonts file the product already loads (`fonts.googleapis.com/css2?family=Instrument+Serif`).
- **UI / body**: Inter Tight.
- **Data / mono**: JetBrains Mono.
- Licence: Instrument Serif, Inter Tight and JetBrains Mono are all SIL Open Font License (Google Fonts) — free for logo and commercial use. The wordmark ships as outlined paths (`final/*.svg`), so no font file is required to reproduce it correctly.

## 6. Don'ts
Don't stretch or squash either mark · don't recolour outside the palette above · don't rotate the M · don't add drop shadows, outlines, gradients or bevels · don't rebuild the wordmark by typing "Meridian" in a live font — use the outlined file · don't use the secondary mark (Settling Line) as an app icon or favicon · don't place the Ink version on a busy background — use the tile version instead.

## 7. File map
```
brand/logo/
  concepts/            working SVGs (symbols, lockups, extracted wordmark)
  final/               horizontal + stacked lockups (source)
  exports/             delivery variants — black / white / amber-mono / square / favicon / app-icon
                        + full web icon set (favicon.ico, PWA icons, site.webmanifest, head-snippet.html)
  presentation.html     self-contained presentation board (open directly in a browser)
  presentation-spec.json
  GUIDELINES.md         this file
```

Questions about usage: whoever owns this repo. Master files live in this `brand/logo/` directory on the `astra-builds/logo-design` branch.
