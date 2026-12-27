// Deterministic static dataset validation and GitHub Pages build for NameWeft.
// Validates data/aliases.json, checks every positive/negative/ambiguous case in
// data/examples.json, and writes an immutable content-addressed JSON release + manifest.json
// under site/data/ ready for static hosting.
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
const latestDate = dataset.entities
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

const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>NameWeft Open Alias Dataset</title>
    <style>
      body { font: 15px/1.6 system-ui, sans-serif; max-width: 680px; margin: 40px auto; padding: 0 20px; color: #1c1917; background: #faf8f4; }
      code { background: #ede9e0; padding: 2px 5px; border-radius: 4px; font-size: 0.92em; }
      a { color: #1e40af; }
      .meta { background: #ffffff; border: 1px solid #d6d1c7; border-radius: 8px; padding: 14px 16px; }
    </style>
  </head>
  <body>
    <h1>NameWeft Open Alias Dataset</h1>
    <p>Static, schema-validated, manufacturer-sourced regional product name dataset (CC0-1.0) published for the NameWeft Chrome extension.</p>
    <div class="meta">
      <p><strong>Current version:</strong> v${manifest.version} (${manifest.published})</p>
      <p><strong>Reviewed models:</strong> ${manifest.entities}</p>
      <p><strong>Manifest:</strong> <a href="data/manifest.json"><code>data/manifest.json</code></a></p>
      <p><strong>Immutable dataset:</strong> <a href="data/${manifest.file}"><code>data/${manifest.file}</code></a></p>
      <p><strong>SHA-256:</strong> <code>${manifest.sha256}</code></p>
    </div>
    <p>Source repository, schema documentation, and contribution forms: <a href="https://github.com/ModelGain/nameweft">github.com/ModelGain/nameweft</a>. Independent public-interest project; not affiliated with eBay or Canon.</p>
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
