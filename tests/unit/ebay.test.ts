import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_EBAY_HOSTS,
  buildAlternateSearchUrl,
  buildManualEbaySearchUrl,
  parseEbaySearchUrl,
} from '../../src/core/ebay.ts';

describe('parseEbaySearchUrl', () => {
  it('accepts all supported HTTPS eBay desktop search URLs', () => {
    for (const host of SUPPORTED_EBAY_HOSTS) {
      const parsed = parseEbaySearchUrl(`https://${host}/sch/i.html?_nkw=Canon+Kiss+X7`);
      expect(parsed).not.toBeNull();
      expect(parsed?.host).toBe(host);
      expect(parsed?.query).toBe('Canon Kiss X7');
    }
  });

  it('rejects non-search pages, unsupported hosts, HTTP live URLs and empty queries', () => {
    expect(parseEbaySearchUrl('https://www.ebay.com/itm/123456789')).toBeNull();
    expect(parseEbaySearchUrl('https://www.ebay.com/sch/i.html?_nkw=   ')).toBeNull();
    expect(parseEbaySearchUrl('http://www.ebay.com/sch/i.html?_nkw=Canon+100D')).toBeNull();
    expect(parseEbaySearchUrl('https://example.com/sch/i.html?_nkw=Canon+100D')).toBeNull();
    expect(parseEbaySearchUrl('http://127.0.0.1:8080/sch/i.html?_nkw=Canon+100D')).toBeNull();
    expect(parseEbaySearchUrl('http://127.0.0.1:8080/sch/i.html?_nkw=Canon+100D', { allowLocalhost: true })?.query).toBe(
      'Canon 100D'
    );
  });
});

describe('buildAlternateSearchUrl', () => {
  it('preserves marketplace, category path and filters, resets pagination, and adds no affiliate params', () => {
    const start =
      'https://www.ebay.co.uk/sch/31388/i.html?_nkw=Canon+Kiss+X7+body+only&_sacat=31388&LH_ItemCondition=3000&LH_BIN=1&LH_PrefLoc=1&_sop=15&_udlo=100&_udhi=400&_pgn=3&_skc=120#top';
    const built = buildAlternateSearchUrl(start, 'Canon 100D body only');
    expect(built).not.toBeNull();
    const u = new URL(built!);
    expect(u.origin).toBe('https://www.ebay.co.uk');
    expect(u.pathname).toBe('/sch/31388/i.html');
    expect(u.searchParams.get('_nkw')).toBe('Canon 100D body only');
    expect(u.searchParams.get('_sacat')).toBe('31388');
    expect(u.searchParams.get('LH_ItemCondition')).toBe('3000');
    expect(u.searchParams.get('LH_BIN')).toBe('1');
    expect(u.searchParams.get('LH_PrefLoc')).toBe('1');
    expect(u.searchParams.get('_sop')).toBe('15');
    expect(u.searchParams.get('_udlo')).toBe('100');
    expect(u.searchParams.get('_udhi')).toBe('400');
    expect(u.searchParams.has('_pgn')).toBe(false);
    expect(u.searchParams.has('_skc')).toBe(false);
    expect(u.hash).toBe('');
    for (const forbidden of ['campid', 'mkevt', 'mkcid', 'mkrid', 'customid', 'toolid', 'utm_source']) {
      expect(u.searchParams.has(forbidden)).toBe(false);
    }
  });
});

describe('buildManualEbaySearchUrl', () => {
  it('builds safe HTTPS search links only for allowlisted eBay hosts', () => {
    expect(buildManualEbaySearchUrl('www.ebay.com', 'Canon Rebel SL1')).toBe(
      'https://www.ebay.com/sch/i.html?_nkw=Canon+Rebel+SL1'
    );
    expect(buildManualEbaySearchUrl('evil.example', 'Canon Rebel SL1')).toBeNull();
  });
});
