# NameWeft Privacy & Network Disclosure

NameWeft is a free, open-source browser extension designed for local-first operation.

## What stays on your device
- **Search queries and eBay pages:** All query parsing and model-name matching happen locally inside your browser against the bundled or cached JSON dataset. Your search terms, eBay URLs, and clicks are **never** sent to ModelGain or any third party.
- **Preferences and cache:** Your on/off switch, per-marketplace hide settings, auto-update preference, and cached validated dataset are stored only in `chrome.storage.local` on your device.
- **No tracking, accounts, or affiliates:** NameWeft does not collect analytics, does not read cookies or eBay account credentials, and does not insert affiliate or referral parameters into links.

## Actual network requests
NameWeft is **not** zero-network by default because it supports optional static dataset updates:

- **Endpoint:** `https://modelgain.github.io/nameweft/data/manifest.json` and, when a newer version exists, the immutable JSON file listed in that manifest under `https://modelgain.github.io/nameweft/data/v<version>/aliases-<hash>.json`.
- **Frequency:** At most once every 24 hours (or when you click **Check for updates** in the popup).
- **Data exposed in transit:** Standard static HTTPS requests (`credentials: 'omit'`, `redirect: 'error'`) expose your IP address and standard browser request headers (such as User-Agent) to GitHub Pages (`modelgain.github.io`), as with any static web fetch. No search queries, page URLs, extension IDs, or identifiers are appended to the request.
- **How to disable:** Uncheck **"Check daily for static dataset updates"** in the NameWeft toolbar popup to run completely offline using the bundled dataset.

## Unified publisher privacy policy
ModelGain's general privacy policy is published at <https://modelgain.com/privacy/>.
