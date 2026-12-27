// Deterministically rasterizes static/icons/icon-{16,32,48,128}.png from brand/nameweft-mark.svg
// using headless Chromium so vector curves, corners, and anti-aliasing match real Chrome rendering.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const ROOT = process.cwd();
const SVG_PATH = path.join(ROOT, 'brand', 'nameweft-mark.svg');
const OUT_DIR = path.join(ROOT, 'static', 'icons');
const SIZES = [16, 32, 48, 128];

const svgSource = fs.readFileSync(SVG_PATH, 'utf8');
fs.mkdirSync(OUT_DIR, { recursive: true });

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nameweft-icons-'));
const proc = spawn(
  CHROMIUM,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--remote-debugging-port=0',
    `--user-data-dir=${path.join(work, 'profile')}`,
    '--no-first-run',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);

let stderr = '';
const wsUrl = await new Promise((resolve, reject) => {
  proc.stderr.on('data', (d) => {
    stderr += d;
    const m = stderr.match(/DevTools listening on (ws:\S+)/);
    if (m) resolve(m[1]);
  });
  setTimeout(() => reject(new Error('Chromium did not start: ' + stderr.slice(-300))), 20000);
});

const browser = await chromium.connectOverCDP(wsUrl);
const ctx = browser.contexts()[0];

try {
  const page = await ctx.newPage();
  const outputs = {};
  for (const size of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html>
      <html>
        <head>
          <style>
            html, body { margin: 0; padding: 0; width: ${size}px; height: ${size}px; background: transparent; overflow: hidden; }
            svg { display: block; width: ${size}px; height: ${size}px; shape-rendering: geometricPrecision; }
          </style>
        </head>
        <body>${svgSource}</body>
      </html>`);
    const dest = path.join(OUT_DIR, `icon-${size}.png`);
    await page.screenshot({ path: dest, omitBackground: true, type: 'png' });
    const buf = fs.readFileSync(dest);
    outputs[`icon-${size}.png`] = {
      bytes: buf.byteLength,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    };
  }
  console.log(JSON.stringify({ source: 'brand/nameweft-mark.svg', icons: outputs }, null, 2));
} finally {
  await browser.close().catch(() => {});
  proc.kill();
  fs.rmSync(work, { recursive: true, force: true });
}
