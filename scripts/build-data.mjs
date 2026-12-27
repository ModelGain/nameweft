// Deterministic static dataset validation and GitHub Pages build for NameWeft.
// Validates data/aliases.json, checks every positive/negative/ambiguous case in
// data/examples.json, and writes an immutable content-addressed JSON release + manifest.json
// plus a branded, accessible landing page under site/ ready for static hosting.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  canonicalJson,
  reviewedCount,
  validateDataset,
  validateManifest,
} from '../src/core/dataset.ts';
import { alternateQuery, alternatives, compile, matchQuery } from '../src/core/match.ts';

const ROOT = process.cwd();
const DATA_PATH = path.join(ROOT, 'data', 'aliases.json');
const EXAMPLES_PATH = path.join(ROOT, 'data', 'examples.json');
const SITE_DIR = path.join(ROOT, 'site');

const rawData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const check = validateDataset(rawData);
if (!check.ok) {
  console.error('Dataset validation failed:\n- ' + check.errors.join('\n- '));
  process.exit(1);
}
const dataset = check.data;
const compiled = compile(dataset);

// Verify positive, negative and ambiguous regression examples against the compiled dataset.
const examples = JSON.parse(fs.readFileSync(EXAMPLES_PATH, 'utf8'));
const exampleErrors = [];

for (const ex of examples.positive ?? []) {
  const res = matchQuery(compiled, ex.query);
  if (res.status !== 'match') {
    exampleErrors.push(`positive "${ex.query}": expected match ${ex.entity}, got ${res.status}`);
    continue;
  }
  if (res.option.entity.id !== ex.entity) {
    exampleErrors.push(`positive "${ex.query}": expected entity ${ex.entity}, got ${res.option.entity.id}`);
    continue;
  }
  const actualAlts = alternatives(res.option).map((a) =>
    alternateQuery(compiled, ex.query, res.option, a.index)
  );
  if (JSON.stringify(actualAlts) !== JSON.stringify(ex.expect_alternatives)) {
    exampleErrors.push(
      `positive "${ex.query}": expected alts ${JSON.stringify(ex.expect_alternatives)}, got ${JSON.stringify(actualAlts)}`
    );
  }
}

for (const ex of examples.negative ?? []) {
  const res = matchQuery(compiled, ex.query);
  if (res.status !== 'none') {
    exampleErrors.push(`negative "${ex.query}" (${ex.reason}): expected none, got ${res.status}`);
  }
}

for (const ex of examples.ambiguous ?? []) {
  const res = matchQuery(compiled, ex.query);
  if (res.status !== 'ambiguous') {
    exampleErrors.push(`ambiguous "${ex.query}": expected ambiguous, got ${res.status}`);
    continue;
  }
  const got = res.options.map((o) => o.entity.id);
  if (JSON.stringify(got) !== JSON.stringify(ex.expect_entities)) {
    exampleErrors.push(
      `ambiguous "${ex.query}": expected ${JSON.stringify(ex.expect_entities)}, got ${JSON.stringify(got)}`
    );
  }
}

if (exampleErrors.length > 0) {
  console.error('Dataset example checks failed:\n- ' + exampleErrors.join('\n- '));
  process.exit(1);
}

// Compute canonical UTF-8 payload and content-addressed immutable path.
const payload = canonicalJson(dataset) + '\n';
const payloadBytes = Buffer.from(payload, 'utf8');
const sha256 = crypto.createHash('sha256').update(payloadBytes).digest('hex');
const relFile = `v${dataset.version}/aliases-${sha256.slice(0, 12)}.json`;

// Derive deterministic publication date from latest review date in the dataset.
const latestDate =
  dataset.entities
    .map((e) => e.review.date)
    .sort()
    .at(-1) ?? '2026-12-27';

const manifest = {
  format: dataset.format,
  version: dataset.version,
  published: latestDate,
  file: relFile,
  sha256,
  bytes: payloadBytes.byteLength,
  entities: reviewedCount(dataset),
  license: dataset.license,
};

const manifestCheck = validateManifest(manifest);
if (!manifestCheck.ok) {
  console.error('Generated manifest failed validation:\n- ' + manifestCheck.errors.join('\n- '));
  process.exit(1);
}

fs.rmSync(SITE_DIR, { recursive: true, force: true });
const outFile = path.join(SITE_DIR, 'data', relFile);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, payloadBytes);
fs.writeFileSync(
  path.join(SITE_DIR, 'data', 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
fs.writeFileSync(path.join(SITE_DIR, '.nojekyll'), '');

// Summarize reviewed coverage by brand for the static landing page.
const activeEntities = dataset.entities.filter((e) => e.status === 'reviewed');
const brandRows = dataset.brands
  .map((b) => {
    const items = activeEntities.filter((e) => e.brand === b.id);
    const cats = [...new Set(items.map((e) => e.category.replace(/-/g, ' ')))].sort().join(', ');
    return `<tr><td><strong>${b.name}</strong></td><td>${items.length}</td><td>${cats}</td></tr>`;
  })
  .join('\n          ');

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="44" height="44" aria-hidden="true">
  <defs>
    <linearGradient id="nw-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#214682"/><stop offset="100%" stop-color="#16315C"/></linearGradient>
    <mask id="nw-wl"><rect width="128" height="128" fill="#FFF"/><rect x="24" y="29" width="40" height="32" fill="#000"/></mask>
    <mask id="nw-wr"><rect width="128" height="128" fill="#FFF"/><rect x="64" y="67" width="40" height="32" fill="#000"/></mask>
    <mask id="nw-wt"><rect width="128" height="128" fill="#FFF"/><rect x="67" y="24" width="32" height="40" fill="#000"/></mask>
    <mask id="nw-wb"><rect width="128" height="128" fill="#FFF"/><rect x="29" y="64" width="32" height="40" fill="#000"/></mask>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#nw-g)"/>
  <rect x="5" y="5" width="118" height="118" rx="27" fill="none" stroke="#FFF" stroke-opacity="0.14" stroke-width="2"/>
  <rect x="35" y="18" width="20" height="92" rx="5" fill="#FAF8F4" mask="url(#nw-wl)"/>
  <rect x="73" y="18" width="20" height="92" rx="5" fill="#FAF8F4" mask="url(#nw-wr)"/>
  <rect x="18" y="35" width="92" height="20" rx="5" fill="#EE7E45" mask="url(#nw-wt)"/>
  <rect x="18" y="73" width="92" height="20" rx="5" fill="#EE7E45" mask="url(#nw-wb)"/>
</svg>`;

const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>NameWeft — Open Product Alias Dataset</title>
    <style>
      :root {
        color-scheme: light dark;
        --bg: #faf8f4;
        --surface: #ffffff;
        --quiet: #f1ece3;
        --border: #d7cfc2;
        --ink: #181613;
        --ink-2: #47423b;
        --muted: #5e584f;
        --accent: #1b3b6f;
        --accent-soft: #edf2f9;
        --weft: #c25521;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #15181e;
          --surface: #1e222b;
          --quiet: #262b36;
          --border: #383e4c;
          --ink: #f3efe8;
          --ink-2: #c5beb4;
          --muted: #9e978c;
          --accent: #82aeeb;
          --accent-soft: #1f2e45;
          --weft: #ec966c;
        }
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: var(--bg);
        color: var(--ink);
        font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      }
      main { max-width: 760px; margin: 0 auto; padding: 36px 20px 56px 20px; }
      header { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
      h1 { margin: 0; font-size: 28px; letter-spacing: -0.02em; line-height: 1.15; }
      h1 span { color: var(--accent); }
      .sub { margin: 3px 0 0 0; color: var(--muted); font-size: 14px; }
      .rule { width: 44px; height: 3px; border-radius: 2px; background: var(--weft); margin: 14px 0 18px 0; }
      .lead { color: var(--ink-2); margin: 0 0 22px 0; }
      .card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 18px 20px;
        margin-bottom: 18px;
      }
      .card-quiet { background: var(--quiet); }
      h2 {
        margin: 0 0 12px 0;
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--ink-2);
      }
      dl { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 8px 14px; margin: 0; }
      dt { font-weight: 600; color: var(--ink-2); }
      dd { margin: 0; word-break: break-all; }
      code {
        background: var(--quiet);
        border: 1px solid var(--border);
        padding: 1px 6px;
        border-radius: 5px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 0.82em;
      }
      a { color: var(--accent); }
      table { width: 100%; border-collapse: collapse; font-size: 14px; }
      th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
      th { font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
      tr:last-child td { border-bottom: 0; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
      .btn {
        display: inline-block;
        padding: 7px 14px;
        border-radius: 7px;
        border: 1px solid var(--accent);
        background: var(--surface);
        color: var(--accent);
        text-decoration: none;
        font-weight: 600;
        font-size: 13.5px;
      }
      .btn:hover { background: var(--accent-soft); }
      footer { margin-top: 26px; font-size: 13px; color: var(--muted); }
      @media (max-width: 560px) {
        dl { grid-template-columns: 1fr; gap: 2px; }
        dt { margin-top: 8px; }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        ${markSvg}
        <div>
          <h1>Name<span>Weft</span> Open Alias Dataset</h1>
          <p class="sub">Static, schema-validated, manufacturer-sourced product names (CC0-1.0)</p>
        </div>
      </header>
      <div class="rule"></div>
      <p class="lead">
        Published automatically for the NameWeft Chrome extension. Every reviewed entry cites at least one
        primary manufacturer page and is verified by SHA-256 checksum and strict schema validation before adoption.
      </p>

      <section class="card" aria-labelledby="release-h">
        <h2 id="release-h">Current Static Release</h2>
        <dl>
          <dt>Version</dt><dd><code>v${manifest.version}</code> (published ${manifest.published})</dd>
          <dt>Reviewed models</dt><dd>${manifest.entities} across ${dataset.brands.length} manufacturers (${manifest.bytes.toLocaleString('en-US')} bytes)</dd>
          <dt>Manifest</dt><dd><a href="data/manifest.json"><code>data/manifest.json</code></a></dd>
          <dt>Immutable JSON</dt><dd><a href="data/${manifest.file}"><code>data/${manifest.file}</code></a></dd>
          <dt>SHA-256</dt><dd><code>${manifest.sha256}</code></dd>
          <dt>License</dt><dd><code>${manifest.license}</code> (Public Domain Dedication)</dd>
        </dl>
      </section>

      <section class="card" aria-labelledby="coverage-h">
        <h2 id="coverage-h">Coverage by Manufacturer</h2>
        <table>
          <thead><tr><th>Manufacturer</th><th>Models</th><th>Categories</th></tr></thead>
          <tbody>
          ${brandRows}
          </tbody>
        </table>
      </section>

      <section class="card card-quiet" aria-labelledby="contribute-h">
        <h2 id="contribute-h">Contribute or Report an Error</h2>
        <p style="margin:0 0 8px 0;color:var(--ink-2);">
          No Git experience required. Ordinary users can suggest manufacturer-verified regional names or
          request immediate retractions through the public repository forms.
        </p>
        <div class="actions">
          <a class="btn" href="https://github.com/ModelGain/nameweft/issues/new?template=suggest-alias.yml">Suggest a verified name</a>
          <a class="btn" href="https://github.com/ModelGain/nameweft/issues/new?template=report-error.yml">Report an error</a>
          <a class="btn" href="https://github.com/ModelGain/nameweft">Source repository</a>
        </div>
      </section>

      <footer>
        Independent, free, open-source public-interest project (MIT code · CC0 data).
        Not affiliated with or endorsed by eBay Inc., Canon Inc., Panasonic Corporation, or Sony Corporation.
      </footer>
    </main>
  </body>
</html>
`;
fs.writeFileSync(path.join(SITE_DIR, 'index.html'), indexHtml);

console.log(
  JSON.stringify({
    version: manifest.version,
    entities: manifest.entities,
    file: `site/data/${manifest.file}`,
    bytes: manifest.bytes,
    sha256: manifest.sha256,
    examplesChecked:
      (examples.positive?.length ?? 0) +
      (examples.negative?.length ?? 0) +
      (examples.ambiguous?.length ?? 0),
  })
);
