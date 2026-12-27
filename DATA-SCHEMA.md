# NameWeft Data Schema (`format: 1`)

The canonical source dataset lives at `data/aliases.json` and is validated by `src/core/dataset.ts` during builds, tests, CI, and inside the Chrome extension before any remote update is accepted.

## Top-level structure (`data/aliases.json`)

| Field | Type | Rules |
| --- | --- | --- |
| `format` | integer | Must be `1`. |
| `version` | integer | Monotonically increasing positive integer (`YYYYMMDDNN`, e.g. `2026122701`). |
| `license` | string | Must be `"CC0-1.0"`. |
| `brands` | array | 1–200 brand records `{ id, name, context }` where `context` is 1–8 lower-case single tokens (e.g. `["canon", "eos"]`). |
| `entities` | array | Up to 5,000 product model entities with unique kebab-case `id`s. |

## Entity record

| Field | Required | Rules |
| --- | --- | --- |
| `id` | yes | Unique lower-case kebab-case slug, e.g. `canon-eos-100d`. |
| `brand` | yes | Must match a `brands[].id`. |
| `category` | yes | Lower-case kebab-case category, e.g. `camera-body`, `mirrorless-camera-body`, `compact-camera`, `bridge-camera`, `film-camera-body`. |
| `released` | no | `YYYY-MM` release month if confirmed by source. |
| `status` | yes | `"reviewed"` (active) or `"retracted"` (inactive, kept for audit trail). |
| `names` | yes | 2–12 `AliasName` entries. |
| `sources` | yes | 1–5 HTTPS sources; `"reviewed"` entities require at least one `type: "manufacturer"` source. |
| `distinct_from` | yes | Array of other existing entity `id`s that buyers often confuse with this model. |
| `review` | yes | `{ date: "YYYY-MM-DD", by: "<reviewer>" }`. |
| `note` | no | Short factual scope note (max 300 chars). |
| `retraction` | if retracted | `{ date: "YYYY-MM-DD", reason: "..." }` (forbidden on `"reviewed"` entries). |

## `AliasName` record

| Field | Rules |
| --- | --- |
| `name` | Official display name, e.g. `"EOS Rebel SL1"`. |
| `kind` | `"regional-name"` or `"model-identifier"`. Never use for merely related models or substitutes. |
| `markets` | 1–6 market/region labels supported by the source (e.g. `["Americas"]`, `["Japan"]`). |
| `search` | Text substituted into the buyer's search query when this alternative is chosen (e.g. `"Rebel SL1"`). |
| `match` | Normalised lower-case phrases that uniquely identify this model even without a brand word (e.g. `["rebel sl1"]`). |
| `match_with_context` | Normalised lower-case phrases that match **only** when a brand context word (`canon`, `eos`) also appears in the query (e.g. `["sl1"]`, `["100d"]`). |

Every phrase across all `"reviewed"` entities must be globally unique (normalized without punctuation/spaces), contain 1–6 words, and include either a digit or at least 2 words.

## Static release manifest (`site/data/manifest.json`)

Generated deterministically by `npm run data:build`:

```json
{
  "format": 1,
  "version": 2026122701,
  "published": "2026-12-27",
  "file": "v2026122701/aliases-<12-hex-sha256>.json",
  "sha256": "<64-hex-sha256>",
  "bytes": 18234,
  "entities": 21,
  "license": "CC0-1.0"
}
```

The extension validates `manifest.json`, verifies the immutable path pattern, enforces byte size limits, checks the SHA-256 digest of the downloaded bytes, and validates the dataset schema before replacing its cached dataset.
