<p align="left">
  <img src="brand/nameweft-lockup.svg" alt="NameWeft — Verified regional product names" width="380" />
</p>

**Discover verified regional product names and official model codes while searching eBay — without changing your original query.**

NameWeft is a free, open-source Chrome extension (Manifest V3) paired with a community-maintainable, manufacturer-sourced open dataset (CC0-1.0). When you search eBay for a supported camera model (for example, `Canon Kiss X7 body only`, `Panasonic Lumix GX85 body`, or `Sony A7 III body only`), NameWeft shows a quiet, keyboard-accessible **"Also sold as"** / **"Also listed as"** bar with verified alternate names (`EOS Rebel SL1`, `EOS 100D`, `LUMIX DMC-GX80`, `ILCE-7M3`) so you can deliberately try same-marketplace alternate searches while keeping your original query, filters, and marketplace intact.

> **Independent public-interest project:** NameWeft is free, has no affiliate links, no ads, no tracking, and no account requirement. It is not affiliated with or endorsed by eBay Inc., Canon Inc., Panasonic Corporation, or Sony Corporation.

## Release status (`1.0.0-rc.1`)

NameWeft `1.0.0-rc.1` is a technically validated release candidate (matching, multi-brand dataset, static update/rollback pipeline, upgrade migration from `0.1.0`, accessibility, and browser integration are verified). **Empirical live-marketplace incremental listing discovery (10 prespecified matched eBay query pairs) and opt-in novice usability trials remain unverified** because automated/headless public HTTP checks to eBay return Akamai HTTP 403 and no bot-evasion workarounds or unsolicited user outreach are performed. Local fixtures verify UX, matching accuracy, and browser behavior only.

## Dataset coverage (`v2026122702` · 81 verified models)

Every `"reviewed"` entity in [`data/aliases.json`](data/aliases.json) cites at least one live HTTPS primary manufacturer source checked directly (`Canon Camera Museum`, `Panasonic Global Digital AV Support`, `Sony Official Help Guide`):

| Manufacturer | Models | Categories | Alias type |
| --- | ---: | --- | --- |
| **Canon** | 46 | EOS Digital SLRs & EOS M (24), PowerShot SD/ELPH · IXUS · IXY compacts (17), 35mm EOS film SLRs (5) | Regional marketing names |
| **Panasonic Lumix** | 19 | Micro Four Thirds bodies (7), travel-zoom & rugged compacts (9), bridge cameras (3) | Regional marketing names |
| **Sony Alpha** | 16 | Alpha full-frame & APS-C mirrorless bodies (`ILCE-*` ↔ `α*` / `A*`) | Official model identifiers |

## What NameWeft does — and does not do

- **Deterministic local matching only:** Exact token boundaries, brand context for short codes (`Canon 100D`, `Lumix GX85`, or `Sony A7 III` match; bare `100D`, `GX85`, or `A7 III` do not), and strict variant protection (`Kiss X7` ≠ `Kiss X7i`, `EOS 200D` ≠ `EOS 200D II`, `Lumix G100` ≠ `G100D`, `Sony A1` ≠ `A1 II`). No fuzzy matching or numeric guessing.
- **Preserves your query and marketplace:** Clicking an alternate name opens a normal same-marketplace eBay search with only the matched model name replaced — keeping words like `"body only"` as well as category, condition, price, location, and sort filters. No auto-navigation, no link rewriting.
- **Differentiates regional names from model codes:** Every hint clearly labels whether it shows **Regional names** or **Model codes**, states scope boundaries (never substitutes, successors, or guaranteed identical SKU/menu language/voltage/bundle), and links directly to the primary manufacturer page checked.
- **Ambiguity handled safely:** If a query mentions multiple models (e.g. `Canon Kiss X7 vs Kiss X7i`), NameWeft asks which model you meant before offering links.
- **Offline-first, accessible & resilient:** Ships with the bundled 81-model seed dataset, supports light and dark mode with WCAG 2.2 AA contrast, survives eBay SPA DOM refreshes cleanly without breaking shopping flows, and always offers a toolbar popup fallback with instant offline lookup and a marketplace selector.

## Supported eBay marketplaces

`ebay.com`, `ebay.co.uk`, `ebay.de`, `ebay.com.au`, `ebay.ca`, `ebay.fr`, `ebay.it`, and `ebay.es` desktop search pages (`/sch/*`).

## Privacy and network behavior

See [PRIVACY.md](PRIVACY.md) for the full disclosure. In brief:

- **Your searches stay on your device.** NameWeft never sends your eBay queries, browsing URLs, or clicks anywhere.
- **Optional static dataset updates:** By default (toggleable in the popup), NameWeft checks once per day for a static `manifest.json` and immutable SHA-256-verified JSON file hosted on `https://modelgain.github.io/nameweft/data/`. That static host sees your IP address and standard HTTP request headers — never your searches, cookies, or eBay activity.
- **No remote code, no affiliate parameters, no telemetry.** If remote updates fail or fail schema/checksum verification, NameWeft atomically keeps the last known-good dataset (or reverts to the bundled seed on request).

## Brand identity

Original vector brand masters, light/dark color tokens, typography, and usage rules live in [`brand/BRAND.md`](brand/BRAND.md) (`brand/nameweft-mark.svg`, `brand/nameweft-mark-light.svg`, `brand/nameweft-mark-mono.svg`, `brand/nameweft-lockup.svg`). Extension raster icons (`16/32/48/128 px`) are generated deterministically from `brand/nameweft-mark.svg` via `npm run icons`.

## Build and test from source

Requires Node.js >= 24 and Python 3 (plus Chromium for icon rasterization and the E2E suite).

```bash
npm ci
npm run icons         # Deterministically rasterize static/icons/icon-{16,32,48,128}.png from SVG master
npm run typecheck     # TypeScript strict check
npm test              # Unit tests (matching, schema, URLs, state/migration, updater)
npm run data:build    # Validate data/aliases.json + examples.json and build static site/
npm run build         # Build deterministic MV3 extension into dist/
npm run test:e2e      # Real headless Chromium MV3 integration test
npm run pack          # Build reproducible ZIP in release/
```

To load the unpacked build in Chrome: open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/`.

## Contributing verified product names

No Git experience is required to suggest a regional product name or report an error — use the GitHub Issue forms in `.github/ISSUE_TEMPLATE/` (`Suggest a verified product alias` / `Report an incorrect match or retraction`).

For pull requests, dataset schema rules, and verification requirements, read [CONTRIBUTING.md](CONTRIBUTING.md) and [DATA-SCHEMA.md](DATA-SCHEMA.md).

## Licensing

- **Code & original brand assets:** MIT License — see [LICENSE](LICENSE).
- **Dataset (`data/`):** CC0 1.0 Universal Public Domain Dedication — see [data/LICENSE](data/LICENSE).
- **Third-party & trademark notices:** see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
