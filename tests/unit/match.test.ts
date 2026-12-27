import { describe, expect, it } from 'vitest';
import { BUNDLED_DATASET } from '../../src/core/seed.ts';
import { alternateQuery, alternatives, compile, lookup, matchQuery } from '../../src/core/match.ts';

const compiled = compile(BUNDLED_DATASET);

describe('matchQuery', () => {
  it('enforces exact boundaries and variant suffixes', () => {
    const x7 = matchQuery(compiled, 'Canon Kiss X7 body only');
    expect(x7.status).toBe('match');
    if (x7.status === 'match') expect(x7.option.entity.id).toBe('canon-eos-100d');

    const x7i = matchQuery(compiled, 'Canon Kiss X7i body only');
    expect(x7i.status).toBe('match');
    if (x7i.status === 'match') expect(x7i.option.entity.id).toBe('canon-eos-700d');

    const d200 = matchQuery(compiled, 'Canon 200D');
    expect(d200.status).toBe('match');
    if (d200.status === 'match') expect(d200.option.entity.id).toBe('canon-eos-200d');

    const d200ii = matchQuery(compiled, 'Canon 200D II');
    expect(d200ii.status).toBe('match');
    if (d200ii.status === 'match') expect(d200ii.option.entity.id).toBe('canon-eos-250d');

    expect(matchQuery(compiled, 'Canon 100D Mark II').status).toBe('none');
    expect(matchQuery(compiled, 'Canon 200D 2').status).toBe('none');
    expect(matchQuery(compiled, 'Canon 258').status).toBe('none');
    expect(matchQuery(compiled, 'Canon 259').status).toBe('none');
  });

  it('requires brand context for short designators', () => {
    expect(matchQuery(compiled, '100D body only').status).toBe('none');
    expect(matchQuery(compiled, 'SL1 body only').status).toBe('none');
    expect(matchQuery(compiled, 'EOS 100D body only').status).toBe('match');
    expect(matchQuery(compiled, 'Canon SL1 body only').status).toBe('match');
  });

  it('prefixes brand context when replacing a brandless match', () => {
    const res = matchQuery(compiled, 'Rebel SL1 used');
    expect(res.status).toBe('match');
    if (res.status !== 'match') return;
    const alts = alternatives(res.option).map((a) => alternateQuery(compiled, 'Rebel SL1 used', res.option, a.index));
    expect(alts).toEqual(['Canon Kiss X7 used', 'Canon 100D used']);
  });

  it('excludes names already present in the query and yields empty alternatives when all are present', () => {
    const two = matchQuery(compiled, 'Canon 700D T5i body');
    expect(two.status).toBe('match');
    if (two.status === 'match') {
      expect(alternatives(two.option).map((a) => a.name.name)).toEqual(['EOS Kiss X7i']);
    }

    const allThree = matchQuery(compiled, 'Canon Kiss X7 Rebel SL1 100D');
    expect(allThree.status).toBe('match');
    if (allThree.status === 'match') {
      expect(alternatives(allThree.option)).toEqual([]);
    }
  });

  it('returns ambiguous when multiple distinct models appear in one query', () => {
    const res = matchQuery(compiled, 'Canon Kiss X7 vs Kiss X7i');
    expect(res.status).toBe('ambiguous');
    if (res.status !== 'ambiguous') return;
    expect(res.options.map((o) => o.entity.id)).toEqual(['canon-eos-100d', 'canon-eos-700d']);
  });
  it('handles multi-brand regional names and model identifiers safely', () => {
    const pana = matchQuery(compiled, 'Panasonic Lumix GX85 body');
    expect(pana.status).toBe('match');
    if (pana.status === 'match') {
      expect(pana.option.entity.id).toBe('panasonic-lumix-gx85');
      expect(alternatives(pana.option).map((a) => alternateQuery(compiled, 'Panasonic Lumix GX85 body', pana.option, a.index))).toEqual([
        'Panasonic Lumix GX80 body',
      ]);
    }

    const sony = matchQuery(compiled, 'Sony A7 III body only');
    expect(sony.status).toBe('match');
    if (sony.status === 'match') {
      expect(sony.option.entity.id).toBe('sony-ilce-7m3');
      expect(alternatives(sony.option).map((a) => alternateQuery(compiled, 'Sony A7 III body only', sony.option, a.index))).toEqual([
        'Sony ILCE-7M3 body only',
      ]);
    }

    const compact = matchQuery(compiled, 'Canon PowerShot SD1000 silver');
    expect(compact.status).toBe('match');
    if (compact.status === 'match') {
      expect(compact.option.entity.id).toBe('canon-ixus-70');
    }

    // Cross-brand and variant safety
    expect(matchQuery(compiled, 'GX85 body').status).toBe('none');
    expect(matchQuery(compiled, 'SD1000 memory card').status).toBe('none');
    expect(matchQuery(compiled, 'Canon G7 X Mark II').status).toBe('none');
    expect(matchQuery(compiled, 'Panasonic Lumix G100D').status).toBe('none');
    expect(matchQuery(compiled, 'Sony A1 II body').status).toBe('none');
  });

  it('prefers specific digit-bearing model codes over generic overlapping words', () => {
    const t3 = matchQuery(compiled, 'Canon Digital Rebel T3 body');
    expect(t3.status).toBe('match');
    if (t3.status === 'match') expect(t3.option.entity.id).toBe('canon-eos-1100d');

    const orig = matchQuery(compiled, 'Canon EOS Digital Rebel body');
    expect(orig.status).toBe('match');
    if (orig.status === 'match') expect(orig.option.entity.id).toBe('canon-eos-300d');
  });
});

describe('lookup', () => {
  it('finds entities by full official name, shorthand, or manual prefix tokens', () => {
    expect(lookup(compiled, 'EOS Rebel SL1').map((e) => e.id)).toEqual(['canon-eos-100d']);
    expect(lookup(compiled, 'Canon 200D II').map((e) => e.id)).toEqual(['canon-eos-250d']);
    expect(lookup(compiled, 'SD1000').map((e) => e.id)).toContain('canon-ixus-70');
    expect(lookup(compiled, 'Lumix GX8').map((e) => e.id)).toContain('panasonic-lumix-gx85');
    expect(lookup(compiled, 'ILCE-7M3').map((e) => e.id)).toEqual(['sony-ilce-7m3']);
    expect(lookup(compiled, 'x')).toEqual([]);
  });
});
