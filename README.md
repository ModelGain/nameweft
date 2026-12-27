# NameWeft

**Discover verified regional product names while searching eBay — without changing your original query.**

NameWeft is a free, open-source Chrome extension (Manifest V3) paired with a community-maintainable, manufacturer-sourced open dataset of regional product names. When you search eBay for a supported camera model (for example, `Canon Kiss X7 body only`), NameWeft shows a small, keyboard-accessible **"Also sold as"** bar with verified alternate regional names (`EOS Rebel SL1`, `EOS 100D`) so you can deliberately try same-marketplace alternate searches while keeping your original query, filters, and marketplace intact.

> **Independent public-interest project:** NameWeft is free, has no affiliate links, no ads, no tracking, and no account requirement. It is not affiliated with or endorsed by eBay Inc. or Canon Inc.

## What NameWeft does — and does not do

- **Deterministic local matching only:** Exact token boundaries, brand context for short codes (`Canon 100D` matches; bare `100D` does not), and strict variant protection (`Kiss X7` ≠ `Kiss X7i`, `EOS 200D` ≠ `EOS 200D II`, `EOS M50` ≠ `EOS M50 Mark II`). No fuzzy matching or numeric guessing.
- **Preserves your query and marketplace:** Clicking an alternate name opens a normal same-marketplace eBay search with only the matched model name replaced — keeping words like `"body only"` as well as category, condition, price, location, and sort filters. No auto-navigation, no link rewriting.
- **Shows scope and manufacturer sources:** Every hint labels itself as **Regional names** (same model family, not guaranteed identical SKU, menu language, charger/voltage, or bundle) and links directly to the primary manufacturer page checked.
- **Ambiguity handled safely:** If a query mentions multiple models (e.g. `Canon Kiss X7 vs Kiss X7i`), NameWeft asks which model you meant before offering links.
- **Works offline & gracefully on layout changes:** Ships with a bundled factual seed dataset (21 Canon Camera Museum models). If eBay's page layout changes, NameWeft never breaks the page and the toolbar popup always provides the active-tab search hints plus an offline local model lookup.
- **Current pilot limitations:** The starter dataset covers 21 manufacturer-verified Canon camera bodies. Real-world incremental listing discovery on live eBay search results has not yet been empirically validated; local fixtures verify UX, matching accuracy, and browser behavior only.

## Supported eBay marketplaces

`ebay.com`, `ebay.co.uk`, `ebay.de`, `ebay.com.au`, `ebay.ca`, `ebay.fr`, `ebay.it`, and `ebay.es` desktop search pages (`/sch/*`).

## Privacy and network behavior

See [PRIVACY.md](PRIVACY.md) for the full disclosure. In brief:

- **Your searches stay on your device.** NameWeft never sends your eBay queries, browsing URLs, or clicks anywhere.
- **Optional static dataset updates:** By default (toggleable in the popup), NameWeft checks once per day for a static `manifest.json` and immutable SHA-256-verified JSON file hosted on `https://modelgain.github.io/nameweft/data/`. That static host sees your IP address and standard HTTP request headers — never your searches, cookies, or eBay activity.
- **No remote code, no affiliate parameters, no telemetry.** If remote updates fail or fail schema/checksum verification, NameWeft keeps the last known-good dataset (or reverts to the bundled seed on request).

## Build and test from source

Requires Node.js >= 24 and Python 3 (plus Chromium for the E2E suite).

```bash
npm ci
npm run typecheck     # TypeScript strict check
npm test              # Unit tests (matching, schema, URLs, state, updater)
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

- **Code:** MIT License — see [LICENSE](LICENSE).
- **Dataset (`data/`):** CC0 1.0 Universal Public Domain Dedication — see [data/LICENSE](data/LICENSE).
- **Third-party & trademark notices:** see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
