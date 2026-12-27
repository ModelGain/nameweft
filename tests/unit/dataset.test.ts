import { describe, expect, it } from 'vitest';
import seedRaw from '../../data/aliases.json';
import examples from '../../data/examples.json';
import {
  DATA_FORMAT,
  MAX_DATASET_BYTES,
  reviewedCount,
  validateDataset,
  validateManifest,
  type Dataset,
} from '../../src/core/dataset.ts';
import { alternateQuery, alternatives, compile, matchQuery } from '../../src/core/match.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function clone(v: unknown): any {
  return JSON.parse(JSON.stringify(v));
}

describe('seed dataset and examples', () => {
  it('validates data/aliases.json with 81 manufacturer-sourced CC0 entities across 3 brands', () => {
    const res = validateDataset(seedRaw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.license).toBe('CC0-1.0');
    expect(res.data.version).toBeGreaterThan(2026122701);
    expect(res.data.brands.map((b) => b.id)).toEqual(['canon', 'panasonic', 'sony']);
    expect(reviewedCount(res.data)).toBe(81);
    for (const e of res.data.entities) {
      expect(e.sources.some((s) => s.type === 'manufacturer' && s.url.startsWith('https://'))).toBe(true);
    }
  });

  it('satisfies every positive, negative and ambiguous case in data/examples.json', () => {
    const res = validateDataset(seedRaw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const c = compile(res.data);

    for (const ex of examples.positive) {
      const m = matchQuery(c, ex.query);
      expect(m.status, ex.query).toBe('match');
      if (m.status !== 'match') continue;
      expect(m.option.entity.id, ex.query).toBe(ex.entity);
      const alts = alternatives(m.option).map((a) => alternateQuery(c, ex.query, m.option, a.index));
      expect(alts, ex.query).toEqual(ex.expect_alternatives);
    }

    for (const ex of examples.negative) {
      expect(matchQuery(c, ex.query).status, `${ex.query} (${ex.reason})`).toBe('none');
    }

    for (const ex of examples.ambiguous) {
      const m = matchQuery(c, ex.query);
      expect(m.status, ex.query).toBe('ambiguous');
      if (m.status !== 'ambiguous') continue;
      expect(m.options.map((o) => o.entity.id), ex.query).toEqual(ex.expect_entities);
    }
  });
});

describe('validateDataset strictness', () => {
  it('rejects duplicate phrases across reviewed entities', () => {
    const bad = clone(seedRaw);
    bad.entities[1].names[0].match.push('kiss x2');
    const res = validateDataset(bad);
    expect(res.ok).toBe(false);
  });

  it('rejects reviewed entities without a manufacturer source', () => {
    const bad = clone(seedRaw);
    bad.entities[0].sources[0].type = 'reference';
    const res = validateDataset(bad);
    expect(res.ok).toBe(false);
  });

  it('rejects non-HTTPS source URLs and unknown keys', () => {
    const bad1 = clone(seedRaw);
    bad1.entities[0].sources[0].url = 'http://global.canon/en/c-museum/product/dslr797.html';
    expect(validateDataset(bad1).ok).toBe(false);

    const bad2 = clone(seedRaw);
    bad2.unexpected = true;
    expect(validateDataset(bad2).ok).toBe(false);
  });

  it('allows retracted entities with retraction metadata and excludes them from matching', () => {
    const copy = clone(seedRaw) as Dataset;
    const target = copy.entities.find((e) => e.id === 'canon-eos-100d')!;
    target.status = 'retracted';
    target.retraction = { date: '2026-12-28', reason: 'Test retraction' };
    const res = validateDataset(copy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const c = compile(res.data);
    expect(matchQuery(c, 'Canon Kiss X7').status).toBe('none');
  });

  it('rejects retracted entities missing retraction metadata', () => {
    const bad = clone(seedRaw);
    bad.entities[0].status = 'retracted';
    expect(validateDataset(bad).ok).toBe(false);
  });
});

describe('validateManifest', () => {
  const good = {
    format: DATA_FORMAT,
    version: 2026122701,
    published: '2026-12-27',
    file: 'v2026122701/aliases-0123456789ab.json',
    sha256: 'a'.repeat(64),
    bytes: 2048,
    entities: 21,
    license: 'CC0-1.0',
  };

  it('accepts a valid immutable manifest', () => {
    expect(validateManifest(good).ok).toBe(true);
  });

  it('rejects path traversal, query strings, invalid sha256, oversized bytes and extra keys', () => {
    expect(validateManifest({ ...good, file: '../evil.json' }).ok).toBe(false);
    expect(validateManifest({ ...good, file: 'v1/aliases-0123456789ab.json?x=1' }).ok).toBe(false);
    expect(validateManifest({ ...good, sha256: 'short' }).ok).toBe(false);
    expect(validateManifest({ ...good, bytes: MAX_DATASET_BYTES + 1 }).ok).toBe(false);
    expect(validateManifest({ ...good, extra: 1 }).ok).toBe(false);
  });
});
