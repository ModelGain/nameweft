import { describe, expect, it } from 'vitest';
import type { Dataset } from '../../src/core/dataset.ts';
import { BUNDLED_DATASET } from '../../src/core/seed.ts';
import {
  SCHEMA_VERSION,
  activeDataset,
  applyPreferencePatch,
  defaultState,
  migrate,
  rollbackToBundled,
} from '../../src/core/state.ts';

function newerDataset(): Dataset {
  return { ...JSON.parse(JSON.stringify(BUNDLED_DATASET)), version: BUNDLED_DATASET.version + 5 };
}

describe('migrate', () => {
  it('returns default schema 3 state for missing, corrupt or legacy scaffold data', () => {
    for (const raw of [
      undefined,
      null,
      42,
      'corrupt',
      {},
      { schema: 1, titles: ['Legacy'] },
      { schema: 2, captures: [{ title: 'Old', url: 'https://example.com', at: 1 }] },
      { schema: 99 },
    ]) {
      expect(migrate(raw, BUNDLED_DATASET)).toEqual(defaultState(BUNDLED_DATASET.version));
    }
  });

  it('preserves valid preferences and valid newer cachedDataset, and drops corrupt or stale caches', () => {
    const newer = newerDataset();
    const valid = migrate(
      {
        schema: SCHEMA_VERSION,
        preferences: { enabled: false, autoUpdate: false, hiddenHosts: ['www.ebay.com', 'evil.example'] },
        cachedDataset: newer,
        update: {
          lastCheckedAt: 1000,
          lastUpdatedAt: 1000,
          lastError: null,
          source: 'remote',
          activeVersion: newer.version,
          activeSha256: 'a'.repeat(64),
        },
      },
      BUNDLED_DATASET
    );
    expect(valid.preferences).toEqual({
      enabled: false,
      autoUpdate: false,
      hiddenHosts: ['www.ebay.com'],
      defaultMarketplace: 'www.ebay.com',
    });
    expect(valid.cachedDataset?.version).toBe(newer.version);
    expect(valid.update.source).toBe('remote');
    expect(activeDataset(valid, BUNDLED_DATASET).version).toBe(newer.version);

    // 0.1.0 -> 1.0.0 state without defaultMarketplace preserves all user preferences and supersedes older cache.
    const older = { ...JSON.parse(JSON.stringify(BUNDLED_DATASET)), version: 2026122701 };
    const from010 = migrate(
      {
        schema: SCHEMA_VERSION,
        preferences: { enabled: false, autoUpdate: false, hiddenHosts: ['www.ebay.de'] },
        cachedDataset: older,
        update: { lastCheckedAt: 1234, lastUpdatedAt: 1234, source: 'remote', activeVersion: 2026122701 },
      },
      BUNDLED_DATASET
    );
    expect(from010.preferences).toEqual({
      enabled: false,
      autoUpdate: false,
      hiddenHosts: ['www.ebay.de'],
      defaultMarketplace: 'www.ebay.com',
    });
    expect(from010.cachedDataset).toBeNull();
    expect(from010.update.source).toBe('bundled');
    expect(from010.update.activeVersion).toBe(BUNDLED_DATASET.version);

    // Corrupt cached dataset falls back cleanly to bundled.
    const corrupt = migrate(
      { schema: SCHEMA_VERSION, preferences: { enabled: true, autoUpdate: true, hiddenHosts: [] }, cachedDataset: { bad: 1 } },
      BUNDLED_DATASET
    );
    expect(corrupt.cachedDataset).toBeNull();
    expect(corrupt.update.source).toBe('bundled');
    expect(activeDataset(corrupt, BUNDLED_DATASET).version).toBe(BUNDLED_DATASET.version);
  });
});

describe('preferences and rollback', () => {
  it('updates preferences and hides/unhides only supported eBay hosts', () => {
    let s = defaultState(BUNDLED_DATASET.version);
    s = applyPreferencePatch(s, {
      enabled: false,
      autoUpdate: false,
      hideHost: 'www.ebay.de',
      defaultMarketplace: 'www.ebay.co.uk',
    });
    s = applyPreferencePatch(s, { hideHost: 'not-ebay.example', defaultMarketplace: 'evil.example' });
    expect(s.preferences).toEqual({
      enabled: false,
      autoUpdate: false,
      hiddenHosts: ['www.ebay.de'],
      defaultMarketplace: 'www.ebay.com',
    });
    s = applyPreferencePatch(s, { unhideHost: 'www.ebay.de', enabled: true, defaultMarketplace: 'www.ebay.co.uk' });
    expect(s.preferences).toEqual({
      enabled: true,
      autoUpdate: false,
      hiddenHosts: [],
      defaultMarketplace: 'www.ebay.co.uk',
    });
  });

  it('rolls back cached remote data to bundled seed without losing preferences', () => {
    const newer = newerDataset();
    const withRemote = migrate(
      {
        schema: SCHEMA_VERSION,
        preferences: {
          enabled: true,
          autoUpdate: false,
          hiddenHosts: ['www.ebay.co.uk'],
          defaultMarketplace: 'www.ebay.co.uk',
        },
        cachedDataset: newer,
        update: { lastCheckedAt: 500, lastUpdatedAt: 500, activeSha256: 'b'.repeat(64) },
      },
      BUNDLED_DATASET
    );
    const rolled = rollbackToBundled(withRemote, BUNDLED_DATASET);
    expect(rolled.cachedDataset).toBeNull();
    expect(rolled.update.source).toBe('bundled');
    expect(rolled.update.activeVersion).toBe(BUNDLED_DATASET.version);
    expect(rolled.preferences).toEqual({
      enabled: true,
      autoUpdate: false,
      hiddenHosts: ['www.ebay.co.uk'],
      defaultMarketplace: 'www.ebay.co.uk',
    });
  });
});
