// Deterministic Manifest V3 build for NameWeft.
// Validates the bundled seed dataset, copies static assets, injects package.json version into
// manifest.json, and bundles background/popup (ESM) plus the eBay search content script (IIFE).
import { build } from 'esbuild';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { validateDataset } from './src/core/dataset.ts';

const seed = JSON.parse(readFileSync('data/aliases.json', 'utf8'));
const seedCheck = validateDataset(seed);
if (!seedCheck.ok) {
  console.error('Seed dataset failed validation:\n- ' + seedCheck.errors.join('\n- '));
  process.exit(1);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync('dist', { recursive: true, force: true });
cpSync('static', 'dist', { recursive: true });

const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
manifest.version = pkg.version;
writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n');

const common = {
  bundle: true,
  target: 'chrome120',
  legalComments: 'eof',
  sourcemap: false,
  minify: false,
  logLevel: 'warning',
};

await build({
  ...common,
  entryPoints: { background: 'src/background.ts', popup: 'src/popup.ts' },
  format: 'esm',
  outdir: 'dist',
});

await build({
  ...common,
  entryPoints: { content: 'src/content.ts' },
  format: 'iife',
  outdir: 'dist',
});
