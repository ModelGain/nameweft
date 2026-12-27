// Pure eBay desktop search URL parser and safe same-market alternate search link builder.
// Never mutates the page, never adds affiliate or tracking parameters, and never leaves
// the buyer's current marketplace origin.

export const SUPPORTED_EBAY_HOSTS = new Set([
  'www.ebay.com',
  'www.ebay.co.uk',
  'www.ebay.de',
  'www.ebay.com.au',
  'www.ebay.ca',
  'www.ebay.fr',
  'www.ebay.it',
  'www.ebay.es',
]);

export interface ParsedEbaySearch {
  origin: string;
  host: string;
  marketplaceLabel: string;
  query: string;
  url: string;
}

const MARKETPLACE_LABELS: Record<string, string> = {
  'www.ebay.com': 'eBay US',
  'www.ebay.co.uk': 'eBay UK',
  'www.ebay.de': 'eBay Germany',
  'www.ebay.com.au': 'eBay Australia',
  'www.ebay.ca': 'eBay Canada',
  'www.ebay.fr': 'eBay France',
  'www.ebay.it': 'eBay Italy',
  'www.ebay.es': 'eBay Spain',
};

/** Pagination parameters that belong to the previous query and should reset on a new search. */
const RESET_PARAMS = ['_pgn', '_skc'];

export function isSupportedEbayHost(hostname: string, allowLocalhost = false): boolean {
  const lower = hostname.toLowerCase();
  if (SUPPORTED_EBAY_HOSTS.has(lower)) return true;
  return allowLocalhost && lower === '127.0.0.1';
}

/**
 * Parses a supported eBay desktop search URL.
 * Returns null if the URL is not a supported search page or has an empty query.
 */
export function parseEbaySearchUrl(
  rawUrl: string,
  options?: { allowLocalhost?: boolean }
): ParsedEbaySearch | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  const allowLocalhost = Boolean(options?.allowLocalhost);
  const isLoopback = allowLocalhost && u.hostname === '127.0.0.1' && u.protocol === 'http:';
  const isLiveEbay = u.protocol === 'https:' && SUPPORTED_EBAY_HOSTS.has(u.hostname.toLowerCase());
  if (!isLiveEbay && !isLoopback) return null;
  if (!u.pathname.startsWith('/sch/')) return null;

  const query = (u.searchParams.get('_nkw') ?? '').trim();
  if (!query || query.length > 500) return null;

  const host = u.hostname.toLowerCase();
  return {
    origin: u.origin,
    host,
    marketplaceLabel: MARKETPLACE_LABELS[host] ?? host,
    query,
    url: u.href,
  };
}

/**
 * Builds a normal same-marketplace eBay search URL with `_nkw` replaced by `newQuery`.
 * Preserves marketplace host, category path, category/condition/price/location/sort filters,
 * resets pagination, and never injects affiliate or tracking parameters.
 */
export function buildAlternateSearchUrl(
  currentUrl: string,
  newQuery: string,
  options?: { allowLocalhost?: boolean }
): string | null {
  const parsed = parseEbaySearchUrl(currentUrl, options);
  const cleanQuery = newQuery.trim();
  if (!parsed || !cleanQuery || cleanQuery.length > 500) return null;

  const u = new URL(parsed.url);
  u.searchParams.set('_nkw', cleanQuery);
  for (const param of RESET_PARAMS) u.searchParams.delete(param);
  u.hash = '';

  // Strict same-origin & same-pathname invariant.
  if (u.origin !== parsed.origin || !u.pathname.startsWith('/sch/')) return null;
  return u.href;
}

/**
 * Builds a clean search URL for a chosen marketplace from the popup's manual lookup tool.
 */
export function buildManualEbaySearchUrl(host: string, query: string): string | null {
  const lower = host.toLowerCase();
  const clean = query.trim();
  if (!SUPPORTED_EBAY_HOSTS.has(lower) || !clean || clean.length > 500) return null;
  const u = new URL(`https://${lower}/sch/i.html`);
  u.searchParams.set('_nkw', clean);
  return u.href;
}
