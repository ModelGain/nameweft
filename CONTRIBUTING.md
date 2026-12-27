# Contributing to NameWeft

Thank you for helping keep NameWeft's open product-name dataset accurate and useful for buyers.

## No Git required: suggest a name or report an error

- **Suggest a verified alias:** Open a GitHub Issue using the **Suggest a verified product alias** form and paste the official manufacturer source URL(s) showing that the names refer to the same product model.
- **Report a wrong match or request a retraction:** Open a GitHub Issue using the **Report an incorrect match or retraction** form. Unsafe or inaccurate matches are retracted promptly by setting `"status": "retracted"` with a reason and bumping the dataset version.

## Pull requests for `data/aliases.json`

Every entry in `data/aliases.json` must meet these factual and legal standards:

1. **Primary manufacturer verification required:** Every `"reviewed"` entity must include at least one `"type": "manufacturer"` HTTPS source (for example, an official manufacturer product page, camera museum archive, official manual, or press release) that explicitly lists the regional names for the same model.
2. **Exact identity, never substitutes:** Only include manufacturer-confirmed regional marketing names (`"regional-name"`) or exact model identifiers (`"model-identifier"`). Do **not** submit successors, predecessors, compatible lenses/accessories, or "similar" products.
3. **Avoid false positives:**
   - Short codes (`100D`, `SL1`, `T5i`, `M50`, `SD1000`, `GX85`, `A7 III`) must go in `match_with_context` so they only trigger when a brand context word (`canon`, `eos`, `powershot`, `panasonic`, `lumix`, `sony`, `alpha`, `ilce`) is in the search.
   - Generic words (like `EOS Hi` or single letters) must not be used as match triggers.
   - Record easily confused models in `distinct_from` (e.g. `canon-eos-100d` vs `canon-eos-700d`, `canon-eos-200d` vs `canon-eos-250d`, `panasonic-lumix-g85` vs `panasonic-lumix-g95`, `sony-ilce-7c` vs `sony-ilce-7cm2`).
4. **Add positive and negative test examples:** Update `data/examples.json` with at least one query that should match and at least one near-miss query that must not match.
5. **Bump `version`:** Increment the integer `version` field in `data/aliases.json` (`YYYYMMDDNN`, e.g. `2026122702`).
6. **Run local validation:**
   ```bash
   npm run typecheck
   npm test
   npm run data:build
   ```

## Contributor rights & license attestation

By submitting a contribution (Issue or Pull Request), you attest that:

- You have the right to submit the factual contribution.
- You did **not** copy proprietary commercial catalogs, paid SKU databases, scraped marketplace listings, third-party specification tables, or copyrighted product copy. (Public access to a website is not a license to copy its tables or prose.)
- Code contributions are submitted under the repository's **MIT License** ([LICENSE](LICENSE)).
- Factual dataset contributions under `data/` are dedicated under **CC0 1.0 Universal** ([data/LICENSE](data/LICENSE)).

## Retracting an entry

Do not silently delete a published entity ID if it was incorrect. Set `"status": "retracted"`, add `"retraction": { "date": "YYYY-MM-DD", "reason": "..." }`, remove any example expecting it to match, bump `version`, and run `npm run data:build`. Retracted entries are never compiled into the matcher.
