# NameWeft Brand Kit

NameWeft is a free, open-source browser extension and CC0 product-name dataset built for calm, verifiable secondhand search discovery.

## Brand concept

A **weft** is the cross-thread woven through parallel vertical warp threads on a loom. NameWeft's mark depicts two parallel Archival Linen warp bars interlaced over and under by two Shuttle Terracotta weft threads inside a Woad Indigo tile — representing distinct regional names of the same product woven together cleanly without rewriting the buyer's original search.

## Logo assets

| File | Purpose |
| --- | --- |
| `brand/nameweft-mark.svg` | Master scalable vector app mark (`128×128` viewBox) for icons, badges, and promo art. |
| `brand/nameweft-mark-light.svg` | Transparent-background weave mark for light editorial surfaces (e.g. eBay hint bar). |
| `brand/nameweft-mark-mono.svg` | Single-ink `currentColor` mark for monochrome, high-contrast, or small inline contexts. |
| `brand/nameweft-lockup.svg` | Horizontal mark + wordmark lockup for README, documentation, and dataset landing pages. |
| `static/icons/icon-{16,32,48,128}.png` | Deterministic raster icons generated from `brand/nameweft-mark.svg` via `npm run icons`. |

### Usage & clearspace
- Maintain at least `12.5%` clearspace around the mark (equal to one warp-bar width).
- Do not stretch, rotate, recolor with marketplace/manufacturer trademark palettes, or add heavy drop shadows.
- Minimum digital icon size is `16×16 px` (use `static/icons/icon-16.png` or simplified over/under weave paths at small sizes).

## Color system

Designed light-first with full `prefers-color-scheme: dark` parity and WCAG 2.2 AA/AAA contrast.

| Role | Light mode | Dark mode | Usage |
| --- | --- | --- | --- |
| Primary Brand (Woad Indigo) | `#1B3B6F` (hover `#12294D`, tint `#EDF2F9`) | `#82AEEB` (tint `#1E2C42`) | Primary actions, links, focus rings, active switches, brand tile |
| Secondary Accent (Shuttle Terracotta) | `#C25521` (tile weft `#EF7F46`, tint `#FDF3EC`) | `#EC966C` | Interlaced weft accent, error/caution emphasis, editorial rule |
| Canvas | `#FAF8F4` (Archival Linen) | `#15181E` (Loom Slate) | Extension popup, dataset page, promo canvas |
| Surface | `#FFFFFF` | `#1E222B` | Content panels, chips, cards |
| Quiet Surface | `#F1ECE3` (Woven Stone) | `#262B36` | Secondary panels, scope pills, caution boxes |
| Border | `#D7CFC2` | `#383E4C` | Hairline dividers and frames |
| Primary Ink | `#181613` (`16.4:1` on canvas) | `#F3EFE8` (`15.1:1`) | Headings, primary copy |
| Secondary Ink | `#47423B` (`9.1:1`) | `#C5BEB4` (`9.8:1`) | Subheadings, evidence text |
| Muted Ink | `#5E584F` (`6.4:1`) | `#9E978C` (`6.3:1`) | Captions, market labels, privacy notes |

## Typography

- **UI & Editorial Sans:** Native system sans stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`) for instant zero-network rendering, crisp OS hinting, and zero third-party font requests.
- **Technical / Data Mono:** `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` for dataset versions, SHA-256 checksums, and immutable manifest paths.

## Non-endorsement & trademark neutrality

NameWeft's mark and palette are original works created for NameWeft. They do not imitate or incorporate any trademark or trade dress of eBay Inc., Canon Inc., Panasonic Corporation, Sony Corporation, or any other marketplace or manufacturer.
