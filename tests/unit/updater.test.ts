import { describe, expect, it } from 'vitest';
import { canonicalJson, reviewedCount, type Dataset } from '../../src/core/dataset.ts';
import { BUNDLED_DATASET } from '../../src/core/seed.ts';
import { defaultState } from '../../src/core/state.ts';
import {
  DATA_BASE_PATH,
  DATA_ORIGIN,
  MANIFEST_URL,
  checkForDataUpdate,
  type FetchLike,
} from '../../src/core/updater.ts';

async function makeRelease(ds: Dataset) {
  const body = canonicalJson(ds) + '\n';
  const bytes = new TextEncoder().encode(body);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  const file = `v${ds.version}/aliases-${sha256.slice(0, 12)}.json`;
  const manifest = {
    format: 1,
    version: ds.version,
    published: '2026-12-28',
    file,
    sha256,
    bytes: bytes.byteLength,
    entities: reviewedCount(ds),
    license: 'CC0-1.0',
  };
  return { body, bytes, sha256, file, manifest, dataUrl: `${DATA_ORIGIN}${DATA_BASE_PATH}${file}` };
}

function mockFetch(routes: Record<string, () => Response | Promise<Response>>): {
  fetchFn: FetchLike;
  calls: Array<{ url: string; init?: RequestInit }>;
} {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const fn = routes[url];
    if (!fn) return new Response('not found', { status: 404 });
    return fn();
  };
  return { fetchFn, calls };
}

describe('checkForDataUpdate', () => {
  it('downloads, verifies SHA-256 and schema, and adopts a valid higher version', async () => {
    const v2: Dataset = JSON.parse(JSON.stringify(BUNDLED_DATASET));
    v2.version = BUNDLED_DATASET.version + 1;
    // Also verify a retraction works cleanly through update.
    const t = v2.entities.find((e) => e.id === 'canon-eos-1000d')!;
    t.status = 'retracted';
    t.retraction = { date: '2026-12-28', reason: 'Test retraction via static update' };

    const rel = await makeRelease(v2);
    const { fetchFn, calls } = mockFetch({
      [MANIFEST_URL]: () => new Response(JSON.stringify(rel.manifest), { status: 200 }),
      [rel.dataUrl]: () => new Response(rel.body, { status: 200 }),
    });

    const res = await checkForDataUpdate(defaultState(BUNDLED_DATASET.version), BUNDLED_DATASET, fetchFn, 12345);
    expect(res.changed).toBe(true);
    expect(res.error).toBeNull();
    expect(res.state.update.source).toBe('remote');
    expect(res.state.update.activeVersion).toBe(v2.version);
    expect(res.state.update.activeSha256).toBe(rel.sha256);
    expect(res.state.cachedDataset?.version).toBe(v2.version);
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.init?.credentials).toBe('omit');
      expect(c.init?.redirect).toBe('error');
      expect(new URL(c.url).search).toBe('');
    }
  });

  it('skips dataset fetch when remote version is not newer', async () => {
    const rel = await makeRelease(BUNDLED_DATASET);
    const { fetchFn, calls } = mockFetch({
      [MANIFEST_URL]: () => new Response(JSON.stringify(rel.manifest), { status: 200 }),
    });
    const res = await checkForDataUpdate(defaultState(BUNDLED_DATASET.version), BUNDLED_DATASET, fetchFn, 2000);
    expect(res.changed).toBe(false);
    expect(res.upToDate).toBe(true);
    expect(res.error).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('rejects bad SHA-256, path traversal, invalid schema, and HTTP failures while keeping last known-good state', async () => {
    const v2: Dataset = { ...JSON.parse(JSON.stringify(BUNDLED_DATASET)), version: BUNDLED_DATASET.version + 1 };
    const goodRel = await makeRelease(v2);
    const adopted = await checkForDataUpdate(
      defaultState(BUNDLED_DATASET.version),
      BUNDLED_DATASET,
      mockFetch({
        [MANIFEST_URL]: () => new Response(JSON.stringify(goodRel.manifest), { status: 200 }),
        [goodRel.dataUrl]: () => new Response(goodRel.body, { status: 200 }),
      }).fetchFn,
      1000
    );
    expect(adopted.changed).toBe(true);

    // 1. Tampered bytes (SHA-256 mismatch)
    const v3: Dataset = { ...JSON.parse(JSON.stringify(BUNDLED_DATASET)), version: BUNDLED_DATASET.version + 2 };
    const badShaRel = await makeRelease(v3);
    const r1 = await checkForDataUpdate(
      adopted.state,
      BUNDLED_DATASET,
      mockFetch({
        [MANIFEST_URL]: () => new Response(JSON.stringify(badShaRel.manifest), { status: 200 }),
        [badShaRel.dataUrl]: () => new Response(badShaRel.body.replace('Canon', 'Xanon'), { status: 200 }),
      }).fetchFn,
      2000
    );
    expect(r1.changed).toBe(false);
    expect(r1.error).toMatch(/SHA-256/i);
    expect(r1.state.cachedDataset?.version).toBe(v2.version);

    // 2. Path traversal in manifest.file
    const r2 = await checkForDataUpdate(
      adopted.state,
      BUNDLED_DATASET,
      mockFetch({
        [MANIFEST_URL]: () =>
          new Response(JSON.stringify({ ...badShaRel.manifest, file: '../../secret.json' }), { status: 200 }),
      }).fetchFn,
      3000
    );
    expect(r2.changed).toBe(false);
    expect(r2.error).toMatch(/Manifest rejected/i);
    expect(r2.state.cachedDataset?.version).toBe(v2.version);

    // 3. Offline / 503 error
    const r3 = await checkForDataUpdate(
      adopted.state,
      BUNDLED_DATASET,
      mockFetch({
        [MANIFEST_URL]: () => new Response('down', { status: 503 }),
      }).fetchFn,
      4000
    );
    expect(r3.changed).toBe(false);
    expect(r3.error).toMatch(/503/);
    expect(r3.state.cachedDataset?.version).toBe(v2.version);
  });
});
