# Third-Party Notices

## Runtime dependencies
NameWeft ships with **zero** third-party runtime npm packages. All extension
runtime code in `src/` is authored directly for NameWeft and bundled with
TypeScript and esbuild during development builds.

## Build and test dependencies (development only)
The following development-only packages are referenced in `package.json` and
`package-lock.json` for local builds, typechecking, unit tests, and Chromium
integration tests (none are bundled into the extension):
- `esbuild` (MIT)
- `typescript` (Apache-2.0)
- `vitest` (MIT)
- `playwright-core` (Apache-2.0)
- `@types/chrome` (MIT)

## Trademarks and sources
- eBay is a trademark of eBay Inc.
- Canon, EOS, Kiss, and Rebel are trademarks of Canon Inc.
- NameWeft is an independent, free public-interest open-source project and is
  not affiliated with, sponsored by, or endorsed by eBay Inc., Canon Inc., or
  any other manufacturer or marketplace.
- Manufacturer product pages cited in `data/aliases.json` remain the property
  of their respective publishers; NameWeft stores only minimal factual model
  names, market labels, source URLs, and short factual verification claims.
