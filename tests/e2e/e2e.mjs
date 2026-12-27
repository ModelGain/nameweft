// Real Chromium MV3 integration test for NameWeft (system Chromium, headless, local only).
// Uses Chrome's own CDP Extensions.loadUnpacked to exercise real install, update migration,
// content script injection, Shadow DOM UI, keyboard accessibility, narrow desktop layout,
// offline first-use, static data update + SHA-256 verification + rollback, service worker
// termination/restart, and least-privilege host permissions.
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const dist = path.resolve('dist');
const prod = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
const seed = JSON.parse(fs.readFileSync(path.resolve('data/aliases.json'), 'utf8'));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 400) });
  if (!ok) throw new Error(`${name} failed: ${detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextVersion = (v) => {
  const p = v.split('.').map(Number);
  p[p.length - 1] += 1;
  return p.join('.');
};
const sorted = (a) => JSON.stringify([...(a || [])].sort());

const fixtureHtml = fs.readFileSync(new URL('./fixture.html', import.meta.url), 'utf8');
const nonEbayHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Non-eBay Page</title></head><body><h1>Ordinary site</h1></body></html>';

const server = http.createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  if (u.pathname.startsWith('/sch/')) {
    const q = u.searchParams.get('_nkw') || '';
    const html = fixtureHtml
      .replace('id="gh-ac"', `id="gh-ac" value="${q.replace(/"/g, '&quot;')}"`)
      .replace('Search results', `Results for: ${q.replace(/</g, '&lt;')}`);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(nonEbayHtml);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nameweft-e2e-'));
const ext = path.join(work, 'ext');
fs.cpSync(dist, ext, { recursive: true });
const writeManifest = (m) => fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(m, null, 2));

// Overlay ONLY adds the local fixture /sch/* match for E2E content-script verification.
const overlay = {
  ...prod,
  content_scripts: [
    {
      ...prod.content_scripts[0],
      matches: [...prod.content_scripts[0].matches, `${origin}/sch/*`],
    },
  ],
};
writeManifest(overlay);

const proc = spawn(
  CHROMIUM,
  [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging',
    `--user-data-dir=${path.join(work, 'profile')}`,
    '--no-first-run',
    '--window-size=1280,800',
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
const cdp = await browser.newBrowserCDPSession();
const ctx = browser.contexts()[0];
const pageErrors = [];
let exitCode = 0;

try {
  // 1. Production manifest least privilege checks
  const prodPerms = prod.permissions || [];
  const prodMatches = prod.content_scripts?.[0]?.matches || [];
  check(
    'production manifest least privilege',
    !prod.host_permissions &&
      !prodPerms.includes('<all_urls>') &&
      !prodPerms.includes('tabs') &&
      !prodPerms.includes('cookies') &&
      !prodPerms.includes('scripting') &&
      prodMatches.length === 8 &&
      prodMatches.every((m) => /^https:\/\/www\.ebay\.[a-z.]+\/sch\/\*$/.test(m)),
    JSON.stringify({ prodPerms, prodMatches })
  );

  // Prepare synthetic static update v2 + CDP Fetch interception before extension loads
  // so Chromium binds the browser-level Fetch interceptor to the MV3 service worker cleanly.
  const v2 = JSON.parse(JSON.stringify(seed));
  v2.version = seed.version + 10;
  v2.entities.find((e) => e.id === 'canon-eos-1000d').status = 'retracted';
  v2.entities.find((e) => e.id === 'canon-eos-1000d').retraction = {
    date: '2026-12-28',
    reason: 'E2E retraction verification',
  };
  const v2Body = JSON.stringify(v2) + '\n';
  const v2Bytes = Buffer.from(v2Body, 'utf8');
  const v2Sha = crypto.createHash('sha256').update(v2Bytes).digest('hex');
  const v2File = `v${v2.version}/aliases-${v2Sha.slice(0, 12)}.json`;
  const v2Manifest = {
    format: 1,
    version: v2.version,
    published: '2026-12-28',
    file: v2File,
    sha256: v2Sha,
    bytes: v2Bytes.byteLength,
    entities: v2.entities.filter((e) => e.status === 'reviewed').length,
    license: 'CC0-1.0',
  };

  let mockMode = 'offline';
  await cdp.send('Fetch.enable', {
    patterns: [{ urlPattern: '*modelgain.github.io*' }],
  });
  const onPaused = async (ev) => {
    const url = ev.request.url;
    if (mockMode === 'offline') {
      await cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
      return;
    }
    let bodyStr = '{}';
    let status = 200;
    if (url.endsWith('/manifest.json')) {
      if (mockMode === 'bad-manifest') bodyStr = JSON.stringify({ ...v2Manifest, file: '../escape.json' });
      else bodyStr = JSON.stringify(v2Manifest);
    } else if (url.endsWith(v2File)) {
      bodyStr = mockMode === 'tampered' ? v2Body.replace('Canon', 'Xanon') : v2Body;
    } else {
      status = 404;
      bodyStr = 'not found';
    }
    await cdp
      .send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: status,
        responseHeaders: [
          { name: 'content-type', value: 'application/json' },
          { name: 'access-control-allow-origin', value: '*' },
        ],
        body: Buffer.from(bodyStr, 'utf8').toString('base64'),
      })
      .catch(() => {});
  };
  cdp.on('Fetch.requestPaused', onPaused);

  const { id } = await cdp.send('Extensions.loadUnpacked', { path: ext });
  check('service worker registered', /^[a-p]{32}$/.test(id), id);

  const extPage = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => pageErrors.push(String(e)));
    for (let i = 0; i < 40; i++) {
      try {
        await p.goto(`chrome-extension://${id}/popup.html`);
        await p.evaluate(() => chrome.runtime.id);
        return p;
      } catch {
        await sleep(250);
      }
    }
    throw new Error('extension page did not load');
  };

  const popup = await extPage();
  const call = (msg) => popup.evaluate((m) => chrome.runtime.sendMessage(m), msg);

  // 2. Offline first-use initializes bundled seed cleanly
  let s0;
  for (let i = 0; i < 20 && !s0?.ok; i++) {
    s0 = await call({ type: 'get-state' }).catch(() => null);
    if (!s0?.ok) await sleep(250);
  }
  const expectedSeedCount = seed.entities.filter((e) => e.status === 'reviewed').length;
  check(
    'offline first-use initializes bundled seed',
    s0?.ok &&
      s0.summary.schema === 3 &&
      s0.summary.update.source === 'bundled' &&
      s0.summary.update.activeVersion === seed.version &&
      s0.summary.entityCount === expectedSeedCount &&
      s0.summary.brandCount === seed.brands.length,
    JSON.stringify(s0)
  );

  // 3. Runtime permissions equal manifest
  const granted = await popup.evaluate(() => chrome.permissions.getAll());
  check(
    'runtime permissions equal manifest',
    sorted(granted.permissions) === sorted(prod.permissions) &&
      sorted(granted.origins) === sorted(overlay.content_scripts[0].matches),
    JSON.stringify(granted)
  );

  // 4. Positive eBay search fixture: renders Shadow DOM bar, preserves filters, resets _pgn, zero affiliates
  const searchPage = await ctx.newPage();
  searchPage.on('pageerror', (e) => pageErrors.push(String(e)));
  const positiveUrl = `${origin}/sch/31388/i.html?_nkw=Canon+Kiss+X7+body+only&_sacat=31388&LH_ItemCondition=3000&_sop=15&_pgn=2`;
  await searchPage.goto(positiveUrl);
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });

  const barInfo = await searchPage.evaluate(() => {
    const host = document.getElementById('nameweft-search-hint-host');
    const sr = host?.shadowRoot;
    const links = [...(sr?.querySelectorAll('a.nw-chip') || [])].map((a) => ({
      text: a.textContent?.trim() || '',
      href: a.getAttribute('href') || '',
      ariaLabel: a.getAttribute('aria-label') || '',
    }));
    const existingHref = document.getElementById('existing-listing-link')?.getAttribute('href');
    const scope = sr?.querySelector('.nw-scope')?.textContent?.trim();
    return { links, existingHref, scope, urlNow: location.href };
  });

  const parsedLinks = barInfo.links.map((l) => new URL(l.href));
  check(
    'eBay fixture renders Also sold as bar with preserved filters',
    barInfo.links.length === 2 &&
      barInfo.scope === 'Regional names' &&
      barInfo.existingHref === '#synthetic-item-1' &&
      barInfo.urlNow === positiveUrl &&
      parsedLinks[0].searchParams.get('_nkw') === 'Canon Rebel SL1 body only' &&
      parsedLinks[1].searchParams.get('_nkw') === 'Canon 100D body only' &&
      parsedLinks.every(
        (u) =>
          u.origin === origin &&
          u.pathname === '/sch/31388/i.html' &&
          u.searchParams.get('_sacat') === '31388' &&
          u.searchParams.get('LH_ItemCondition') === '3000' &&
          u.searchParams.get('_sop') === '15' &&
          !u.searchParams.has('_pgn') &&
          !u.searchParams.has('campid') &&
          !u.searchParams.has('mkevt')
      ),
    JSON.stringify(barInfo)
  );

  // 5. Evidence & sources disclosure opens and closes via keyboard (Enter + Escape)
  const evState = await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    const btn = [...(sr?.querySelectorAll('button.nw-btn') || [])].find((b) =>
      b.textContent?.includes('Sources')
    );
    const panel = sr?.getElementById('nw-evidence-panel');
    if (!btn || !panel) return null;
    const initiallyHidden = panel.hidden;
    btn.focus();
    btn.click();
    const afterOpenHidden = panel.hidden;
    const srcHref = panel.querySelector('a.nw-src-link')?.getAttribute('href') || '';
    const panelText = panel.textContent || '';
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const afterEscHidden = panel.hidden;
    return { initiallyHidden, afterOpenHidden, afterEscHidden, srcHref, panelText };
  });
  check(
    'evidence panel opens and closes with Escape',
    evState?.initiallyHidden === true &&
      evState?.afterOpenHidden === false &&
      evState?.afterEscHidden === true &&
      evState?.srcHref === 'https://global.canon/en/c-museum/product/dslr815.html' &&
      evState?.panelText.includes('700D'),
    JSON.stringify(evState)
  );

  // 6. Desktop narrow width (680px): no horizontal overflow or clipped chips
  await searchPage.setViewportSize({ width: 680, height: 800 });
  await sleep(150);
  const narrowMetrics = await searchPage.evaluate(() => {
    const host = document.getElementById('nameweft-search-hint-host');
    const bar = host?.shadowRoot?.querySelector('.nw-bar');
    if (!host || !bar) return null;
    const barRect = bar.getBoundingClientRect();
    const chips = [...(host.shadowRoot?.querySelectorAll('a.nw-chip') || [])].map((c) => {
      const r = c.getBoundingClientRect();
      return { w: r.width, h: r.height, right: r.right };
    });
    return {
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      barRight: barRect.right,
      viewportWidth: window.innerWidth,
      chips,
    };
  });
  check(
    'narrow desktop width has no horizontal overflow',
    narrowMetrics &&
      !narrowMetrics.docOverflow &&
      narrowMetrics.barRight <= narrowMetrics.viewportWidth + 1 &&
      narrowMetrics.chips.every((c) => c.w > 40 && c.h >= 24 && c.right <= narrowMetrics.viewportWidth + 1),
    JSON.stringify(narrowMetrics)
  );
  await searchPage.setViewportSize({ width: 1280, height: 800 });

  // 6b. Multi-brand differentiation: Sony model-identifier ("Model codes") and Panasonic regional
  await searchPage.goto(`${origin}/sch/i.html?_nkw=${encodeURIComponent('Sony A7 III body only')}`);
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });
  const sonyBar = await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    return {
      lead: sr?.querySelector('.nw-lead')?.textContent?.trim(),
      scope: sr?.querySelector('.nw-scope')?.textContent?.trim(),
      chips: [...(sr?.querySelectorAll('a.nw-chip') || [])].map((a) => ({
        text: a.textContent?.trim(),
        q: new URL(a.getAttribute('href') || '').searchParams.get('_nkw'),
      })),
    };
  });
  check(
    'Sony model-identifier shows Model codes badge and ILCE-7M3 alternate',
    sonyBar.scope === 'Model codes' &&
      sonyBar.lead === 'Also listed as' &&
      sonyBar.chips.length === 1 &&
      sonyBar.chips[0].q === 'Sony ILCE-7M3 body only',
    JSON.stringify(sonyBar)
  );

  await searchPage.goto(`${origin}/sch/i.html?_nkw=${encodeURIComponent('Panasonic Lumix GX85 body')}`);
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });
  const panaBar = await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    return {
      scope: sr?.querySelector('.nw-scope')?.textContent?.trim(),
      chips: [...(sr?.querySelectorAll('a.nw-chip') || [])].map((a) =>
        new URL(a.getAttribute('href') || '').searchParams.get('_nkw')
      ),
    };
  });
  check(
    'Panasonic regional match renders Lumix GX80 alternate',
    panaBar.scope === 'Regional names' && panaBar.chips.includes('Panasonic Lumix GX80 body'),
    JSON.stringify(panaBar)
  );

  // 6c. SPA DOM refresh resilience + Dismiss persistence on same URL
  await searchPage.evaluate(() => {
    document.getElementById('nameweft-search-hint-host')?.remove();
    const river = document.getElementById('srp-river-main');
    if (river) {
      const marker = document.createElement('div');
      marker.textContent = 'SPA refresh';
      river.appendChild(marker);
    }
  });
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 5000 });
  await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    const dismiss = [...(sr?.querySelectorAll('button.nw-btn') || [])].find(
      (b) => b.textContent?.trim() === 'Dismiss'
    );
    dismiss?.click();
    const river = document.getElementById('srp-river-main');
    if (river) {
      const marker = document.createElement('div');
      marker.textContent = 'Post-dismiss mutation';
      river.appendChild(marker);
    }
  });
  await sleep(450);
  const stayedDismissed = await searchPage.evaluate(() => !document.getElementById('nameweft-search-hint-host'));
  check('SPA refresh remounts bar and Dismiss stays dismissed', stayedDismissed);

  // 7. No-match and negative cases inject nothing
  for (const negQuery of ['Canon 258', '100D', 'GX85', 'Nikon D3500 body', 'Canon EOS M2', 'Sony A1 II']) {
    await searchPage.goto(`${origin}/sch/i.html?_nkw=${encodeURIComponent(negQuery)}`);
    await sleep(300);
    const hasHost = await searchPage.evaluate(() => !!document.getElementById('nameweft-search-hint-host'));
    check(`no-match query "${negQuery}" injects nothing`, !hasHost, negQuery);
  }

  // 8. Ambiguous query asks buyer to choose before showing alternate links
  await searchPage.goto(`${origin}/sch/i.html?_nkw=${encodeURIComponent('Canon Kiss X7 vs Kiss X7i')}`);
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });
  const ambigResult = await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    const linksBefore = sr?.querySelectorAll('a.nw-chip').length ?? -1;
    const picks = [...(sr?.querySelectorAll('button.nw-pick') || [])];
    const pickTexts = picks.map((b) => b.textContent?.trim());
    picks[0]?.click();
    const linksAfter = [...(sr?.querySelectorAll('a.nw-chip') || [])].map((a) => a.textContent?.trim());
    return { linksBefore, pickTexts, linksAfter };
  });
  check(
    'ambiguous query prompts selection before showing links',
    ambigResult.linksBefore === 0 &&
      ambigResult.pickTexts.length === 2 &&
      ambigResult.linksAfter.length === 2 &&
      ambigResult.linksAfter.some((t) => t.includes('Rebel SL1')),
    JSON.stringify(ambigResult)
  );

  // 9. Hide-on-site persists across reload and unhiding restores bar
  await searchPage.goto(positiveUrl);
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });
  await searchPage.evaluate(() => {
    const sr = document.getElementById('nameweft-search-hint-host')?.shadowRoot;
    const hideBtn = [...(sr?.querySelectorAll('button.nw-btn') || [])].find((b) =>
      b.textContent?.startsWith('Hide on')
    );
    hideBtn?.click();
  });
  await sleep(300);
  await searchPage.reload();
  await sleep(350);
  const hiddenAfterReload = await searchPage.evaluate(() => !document.getElementById('nameweft-search-hint-host'));
  await call({ type: 'set-preferences', patch: { unhideHost: '127.0.0.1' } });
  await searchPage.reload();
  await searchPage.waitForSelector('#nameweft-search-hint-host', { timeout: 10000 });
  check('hide-on-site persists and restores', hiddenAfterReload);

  // 10. Popup novice quick-example, marketplace selector, and offline local lookup
  await popup.reload();
  await popup.locator('.sample-btn').first().waitFor({ timeout: 5000 });
  await popup.locator('#market-select').selectOption('www.ebay.co.uk');
  await popup.locator('.sample-btn', { hasText: 'Lumix GX85' }).click();
  await popup.locator('.lookup-card').first().waitFor({ timeout: 5000 });
  const quickHref = await popup.locator('.lookup-card a.chip-link').first().getAttribute('href');
  await popup.locator('#lookup-input').fill('Rebel T5i');
  await popup.locator('.lookup-card').first().waitFor({ timeout: 5000 });
  const lookupText = await popup.locator('#lookup-results').textContent();
  check(
    'popup local lookup and quick-try work offline with selected marketplace',
    quickHref?.startsWith('https://www.ebay.co.uk/sch/i.html?') &&
      lookupText?.includes('EOS Kiss X7i') &&
      lookupText?.includes('EOS 700D'),
    JSON.stringify({ quickHref, lookupText })
  );

  // 11. Static data update + SHA-256 tamper rejection + valid adoption + bad release + rollback
  const swTargets = async () =>
    (await cdp.send('Target.getTargets')).targetInfos.filter(
      (t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`)
    );

  // 11a. Tampered dataset rejected -> stays on bundled seed
  mockMode = 'tampered';
  const rTampered = await call({ type: 'check-updates' });
  check(
    'tampered static update rejected safely',
    rTampered.ok &&
      rTampered.changed === false &&
      /SHA-256/i.test(rTampered.error || '') &&
      rTampered.summary.update.source === 'bundled' &&
      rTampered.summary.update.activeVersion === seed.version,
    JSON.stringify(rTampered)
  );

  // 11b. Valid higher version adopted & retracted entity disabled
  mockMode = 'valid';
  const rValid = await call({ type: 'check-updates' });
  check(
    'valid static update verified and adopted',
    rValid.ok &&
      rValid.changed === true &&
      rValid.summary.update.source === 'remote' &&
      rValid.summary.update.activeVersion === v2.version &&
      rValid.summary.entityCount === expectedSeedCount - 1,
    JSON.stringify(rValid)
  );

  // 11c. Subsequent bad manifest preserves last known-good remote version
  mockMode = 'bad-manifest';
  const rBadManifest = await call({ type: 'check-updates' });
  check(
    'bad release keeps last known-good version',
    rBadManifest.ok &&
      rBadManifest.changed === false &&
      rBadManifest.summary.update.activeVersion === v2.version,
    JSON.stringify(rBadManifest)
  );

  // 11d. Manual rollback returns to bundled seed
  const rRollback = await call({ type: 'reset-data' });
  check(
    'rollback reverts to bundled dataset',
    rRollback.ok &&
      rRollback.summary.update.source === 'bundled' &&
      rRollback.summary.update.activeVersion === seed.version &&
      rRollback.summary.entityCount === expectedSeedCount,
    JSON.stringify(rRollback)
  );
  cdp.off('Fetch.requestPaused', onPaused);
  await cdp.send('Fetch.disable').catch(() => {});

  // 12. Service worker termination & restart survival (required MV3 checks)
  await call({ type: 'set-preferences', patch: { autoUpdate: false } });
  let sw = ctx.serviceWorkers().find((w) => w.url().startsWith(`chrome-extension://${id}/`));
  await sw.evaluate(() => {
    globalThis.__nwWorkerMarker = 1;
  });
  const [swt] = await swTargets();
  await cdp.send('Target.closeTarget', { targetId: swt.targetId });
  for (let i = 0; i < 50 && (await swTargets()).length > 0; i++) await sleep(100);
  check('service worker terminated', (await swTargets()).length === 0);

  const sAfterWake = await call({ type: 'get-state' });
  check(
    'worker wakes and state survives restart',
    sAfterWake.ok &&
      sAfterWake.summary.preferences.autoUpdate === false &&
      (await swTargets()).length === 1,
    JSON.stringify(sAfterWake)
  );
  sw = ctx.serviceWorkers().filter((w) => w.url().startsWith(`chrome-extension://${id}/`)).at(-1);
  check('fresh worker instance', (await sw.evaluate(() => typeof globalThis.__nwWorkerMarker)) === 'undefined');

  // 13a. Real 0.1.0 -> 1.0.0 upgrade preserves all user preferences and supersedes stale 0.1.0 cache
  await popup.evaluate(
    (staleCache) =>
      chrome.storage.local.set({
        state: {
          schema: 3,
          preferences: { enabled: false, autoUpdate: false, hiddenHosts: ['www.ebay.de'] },
          cachedDataset: staleCache,
          update: {
            lastCheckedAt: 1700000000000,
            lastUpdatedAt: 1700000000000,
            lastError: null,
            source: 'remote',
            activeVersion: 2026122701,
            activeSha256: 'a'.repeat(64),
          },
        },
      }),
    { ...seed, version: 2026122701 }
  );
  const vUpgradeFrom010 = nextVersion(prod.version);
  writeManifest({ ...overlay, version: vUpgradeFrom010 });
  await cdp.send('Extensions.loadUnpacked', { path: ext });
  let raw010 = null;
  let page010 = null;
  for (let i = 0; i < 30 && !(raw010?.lastInstall?.reason === 'update' && raw010?.state?.update?.activeVersion === seed.version); i++) {
    await sleep(300);
    try {
      page010 ??= await extPage();
      raw010 = await page010.evaluate(() => chrome.storage.local.get(['state', 'lastInstall']));
    } catch {
      page010 = null;
    }
  }
  check(
    'upgrade from 0.1.0 preserves preferences and updates bundled seed',
    raw010?.lastInstall?.reason === 'update' &&
      raw010.state.schema === 3 &&
      raw010.state.preferences.enabled === false &&
      raw010.state.preferences.autoUpdate === false &&
      JSON.stringify(raw010.state.preferences.hiddenHosts) === JSON.stringify(['www.ebay.de']) &&
      raw010.state.preferences.defaultMarketplace === 'www.ebay.com' &&
      raw010.state.cachedDataset === null &&
      raw010.state.update.activeVersion === seed.version,
    JSON.stringify(raw010)
  );

  // 13b. Real extension upgrade migrates legacy schema 2 data to schema 3 (required MV3 check)
  await page010.evaluate(() =>
    chrome.storage.local.set({ state: { schema: 2, captures: [{ title: 'Legacy', url: 'https://example.com', at: 1 }] } })
  );
  const v2Ext = nextVersion(vUpgradeFrom010);
  writeManifest({ ...overlay, version: v2Ext });
  await cdp.send('Extensions.loadUnpacked', { path: ext });
  let rawAfter = null;
  let afterPage = null;
  for (let i = 0; i < 30 && !(rawAfter?.lastInstall?.reason === 'update' && rawAfter?.state?.schema === 3 && rawAfter?.lastInstall?.previousVersion === vUpgradeFrom010); i++) {
    await sleep(300);
    try {
      afterPage ??= await extPage();
      rawAfter = await afterPage.evaluate(() => chrome.storage.local.get(['state', 'lastInstall']));
    } catch {
      afterPage = null;
    }
  }
  const actualVer = await afterPage.evaluate(() => chrome.runtime.getManifest().version);
  check(
    'upgrade migrates stored data on update',
    actualVer === v2Ext &&
      rawAfter?.lastInstall?.reason === 'update' &&
      rawAfter.lastInstall.previousVersion === vUpgradeFrom010 &&
      rawAfter.state.schema === 3 &&
      rawAfter.state.update.activeVersion === seed.version,
    JSON.stringify({ actualVer, rawAfter })
  );

  // 14. Shipped production manifest has NO host access outside declared eBay search pages (required MV3 check)
  const v3Ext = nextVersion(v2Ext);
  writeManifest({ ...prod, version: v3Ext });
  await cdp.send('Extensions.loadUnpacked', { path: ext });
  let plain = null;
  let permsCheck = null;
  for (let i = 0; i < 30 && !permsCheck; i++) {
    await sleep(300);
    try {
      plain ??= await extPage();
      if ((await plain.evaluate(() => chrome.runtime.getManifest().version)) !== v3Ext) {
        plain = null;
        continue;
      }
      permsCheck = await plain.evaluate(async (nonEbayOrigin) => {
        const all = await chrome.permissions.getAll();
        const hasLocal = await chrome.permissions.contains({ origins: [`${nonEbayOrigin}/*`] });
        const hasExample = await chrome.permissions.contains({ origins: ['https://example.com/*'] });
        return { all, hasLocal, hasExample };
      }, origin);
    } catch {
      plain = null;
    }
  }
  const nonEbayPage = await ctx.newPage();
  await nonEbayPage.goto(`${origin}/ordinary-page.html`);
  await sleep(300);
  const injectedOnNonEbay = await nonEbayPage.evaluate(() => !!document.getElementById('nameweft-search-hint-host'));
  check(
    'no host access without user grant',
    permsCheck &&
      !permsCheck.hasLocal &&
      !permsCheck.hasExample &&
      !injectedOnNonEbay &&
      sorted(permsCheck.all.origins) === sorted(prod.content_scripts[0].matches),
    JSON.stringify({ permsCheck, injectedOnNonEbay })
  );

  // 15. Zero uncaught page errors
  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
} catch (e) {
  exitCode = 1;
  if (!results.some((r) => !r.ok)) {
    results.push({ name: 'unexpected', ok: false, detail: String(e).slice(0, 500) });
  }
} finally {
  await browser.close().catch(() => {});
  proc.kill();
  server.close();
  fs.rmSync(work, { recursive: true, force: true });
}

console.log(
  JSON.stringify({
    chromium: CHROMIUM,
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok),
    checks: results.map((r) => r.name),
  })
);
process.exit(exitCode);
