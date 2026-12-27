// Dataset types and the single validator used by the extension (bundled seed and downloaded
// updates), the unit tests and the static data build. Anything that fails here is never used.
import { phraseKey, phraseTokens } from './normalize.ts';

export const DATA_FORMAT = 1;
export const NAME_KINDS = ['regional-name', 'model-identifier'] as const;
export const STATUSES = ['reviewed', 'retracted'] as const;
export const MAX_ENTITIES = 5000;
export const MAX_PHRASE_TOKENS = 6;
export const MAX_MANIFEST_BYTES = 16 * 1024;
export const MAX_DATASET_BYTES = 1024 * 1024;

export interface DataManifest {
  format: typeof DATA_FORMAT;
  version: number;
  published: string;
  file: string;
  sha256: string;
  bytes: number;
  entities: number;
  license: 'CC0-1.0';
}

export type ManifestValidation = { ok: true; manifest: DataManifest } | { ok: false; errors: string[] };

export type NameKind = (typeof NAME_KINDS)[number];

export interface Brand {
  id: string;
  name: string;
  /** Words that must appear somewhere in a query before a short designator may match. */
  context: string[];
}

export interface AliasName {
  name: string;
  kind: NameKind;
  markets: string[];
  /** Text inserted into the search box when the buyer chooses this name. */
  search: string;
  /** Phrases that identify this name on their own. */
  match: string[];
  /** Short phrases that identify this name only when a brand context word is in the query. */
  match_with_context: string[];
}

export interface Source {
  url: string;
  publisher: string;
  type: 'manufacturer' | 'reference';
  checked: string;
  claim: string;
}

export interface Entity {
  id: string;
  brand: string;
  category: string;
  released?: string;
  status: (typeof STATUSES)[number];
  names: AliasName[];
  sources: Source[];
  distinct_from: string[];
  review: { date: string; by: string };
  note?: string;
  retraction?: { date: string; reason: string };
}

export interface Dataset {
  format: typeof DATA_FORMAT;
  version: number;
  license: 'CC0-1.0';
  brands: Brand[];
  entities: Entity[];
}

export type Validation = { ok: true; data: Dataset } | { ok: false; errors: string[] };

const ID = /^[a-z0-9][a-z0-9-]{1,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const ENTITY_KEYS = new Set(['id', 'brand', 'category', 'released', 'status', 'names', 'sources', 'distinct_from', 'review', 'note', 'retraction']);
const NAME_KEYS = new Set(['name', 'kind', 'markets', 'search', 'match', 'match_with_context']);
const SOURCE_KEYS = new Set(['url', 'publisher', 'type', 'checked', 'claim']);
const TOP_KEYS = new Set(['format', 'version', 'license', 'brands', 'entities']);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max && v === v.trim();
const strList = (v: unknown, maxItems: number, maxLen: number): v is string[] => Array.isArray(v) && v.length <= maxItems && v.every((s) => isStr(s, maxLen));

function httpsUrl(v: unknown): boolean {
  if (!isStr(v, 500)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}

function extraKeys(o: Record<string, unknown>, allowed: Set<string>): string[] {
  return Object.keys(o).filter((k) => !allowed.has(k));
}

/** Validates untrusted JSON. Returns the same object typed as Dataset when every rule holds. */
export function validateDataset(raw: unknown): Validation {
  const errors: string[] = [];
  const err = (m: string) => { if (errors.length < 50) errors.push(m); };
  if (!isObj(raw)) return { ok: false, errors: ['dataset must be an object'] };
  for (const k of extraKeys(raw, TOP_KEYS)) err(`unknown top-level key "${k}"`);
  if (raw.format !== DATA_FORMAT) err(`format must be ${DATA_FORMAT}`);
  if (!Number.isSafeInteger(raw.version) || (raw.version as number) < 1) err('version must be a positive integer');
  if (raw.license !== 'CC0-1.0') err('license must be CC0-1.0');

  const brandContext = new Map<string, Set<string>>();
  if (!Array.isArray(raw.brands) || raw.brands.length < 1 || raw.brands.length > 200) err('brands must be a non-empty array');
  else for (const [i, b] of raw.brands.entries()) {
    const at = `brands[${i}]`;
    if (!isObj(b) || !isStr(b.id, 40) || !ID.test(b.id)) { err(`${at}: invalid id`); continue; }
    if (brandContext.has(b.id)) err(`${at}: duplicate brand ${b.id}`);
    if (!isStr(b.name, 40)) err(`${at}: name required`);
    if (!strList(b.context, 8, 30) || b.context.length < 1 || !b.context.every((w) => phraseTokens(w).length === 1 && phraseTokens(w)[0] === w)) {
      err(`${at}: context must be 1-8 lower-case single words`);
    }
    brandContext.set(b.id, new Set(Array.isArray(b.context) ? (b.context as string[]) : []));
  }

  const ids = new Set<string>();
  const phraseOwner = new Map<string, string>();
  const searchOwner = new Map<string, string>();
  if (!Array.isArray(raw.entities) || raw.entities.length > MAX_ENTITIES) {
    err(`entities must be an array of at most ${MAX_ENTITIES}`);
  } else {
    for (const e of raw.entities) if (isObj(e) && typeof e.id === 'string') {
      if (ids.has(e.id)) err(`duplicate entity id ${e.id}`);
      ids.add(e.id);
    }
    for (const [i, e] of raw.entities.entries()) {
      const at = isObj(e) && typeof e.id === 'string' ? e.id : `entities[${i}]`;
      if (!isObj(e)) { err(`${at}: must be an object`); continue; }
      for (const k of extraKeys(e, ENTITY_KEYS)) err(`${at}: unknown key "${k}"`);
      if (!isStr(e.id, 81) || !ID.test(e.id)) err(`${at}: id must be lower-case kebab-case`);
      if (!isStr(e.brand, 40) || !brandContext.has(e.brand)) err(`${at}: unknown brand`);
      if (!isStr(e.category, 40) || !/^[a-z][a-z-]+$/.test(e.category)) err(`${at}: category must be lower-case kebab-case`);
      if (e.released !== undefined && !(isStr(e.released, 7) && MONTH.test(e.released))) err(`${at}: released must be YYYY-MM`);
      if (!STATUSES.includes(e.status as never)) err(`${at}: status must be reviewed or retracted`);
      if (e.note !== undefined && !isStr(e.note, 300)) err(`${at}: note must be at most 300 characters`);
      if (!isObj(e.review) || !isStr(e.review.date, 10) || !DATE.test(e.review.date) || !isStr(e.review.by, 80)) err(`${at}: review needs date and by`);
      if (e.status === 'retracted' && (!isObj(e.retraction) || !isStr(e.retraction.date, 10) || !DATE.test(e.retraction.date) || !isStr(e.retraction.reason, 300))) {
        err(`${at}: retracted entries need retraction.date and retraction.reason`);
      }
      if (e.status !== 'retracted' && e.retraction !== undefined) err(`${at}: retraction only allowed on retracted entries`);
      if (!Array.isArray(e.distinct_from) || !e.distinct_from.every((d) => typeof d === 'string' && ids.has(d) && d !== e.id)) {
        err(`${at}: distinct_from must list other existing entity ids`);
      }

      if (!Array.isArray(e.sources) || e.sources.length < 1 || e.sources.length > 5) err(`${at}: 1-5 sources required`);
      else {
        for (const [j, s] of e.sources.entries()) {
          if (!isObj(s)) { err(`${at}.sources[${j}]: must be an object`); continue; }
          for (const k of extraKeys(s, SOURCE_KEYS)) err(`${at}.sources[${j}]: unknown key "${k}"`);
          if (!httpsUrl(s.url)) err(`${at}.sources[${j}]: url must be https`);
          if (!isStr(s.publisher, 120)) err(`${at}.sources[${j}]: publisher required`);
          if (s.type !== 'manufacturer' && s.type !== 'reference') err(`${at}.sources[${j}]: type must be manufacturer or reference`);
          if (!isStr(s.checked, 10) || !DATE.test(s.checked)) err(`${at}.sources[${j}]: checked must be YYYY-MM-DD`);
          if (!isStr(s.claim, 400)) err(`${at}.sources[${j}]: claim required`);
        }
        if (e.status === 'reviewed' && !e.sources.some((s) => isObj(s) && s.type === 'manufacturer')) {
          err(`${at}: reviewed entries need at least one manufacturer source`);
        }
      }

      if (!Array.isArray(e.names) || e.names.length < 2 || e.names.length > 12) { err(`${at}: 2-12 names required`); continue; }
      const live = e.status === 'reviewed';
      const ctx = brandContext.get(String(e.brand)) ?? new Set<string>();
      for (const [j, n] of e.names.entries()) {
        const nat = `${at}.names[${j}]`;
        if (!isObj(n)) { err(`${nat}: must be an object`); continue; }
        for (const k of extraKeys(n, NAME_KEYS)) err(`${nat}: unknown key "${k}"`);
        if (!isStr(n.name, 60)) err(`${nat}: name required`);
        if (!NAME_KINDS.includes(n.kind as never)) err(`${nat}: kind must be one of ${NAME_KINDS.join(', ')}`);
        if (!strList(n.markets, 6, 40) || n.markets.length < 1) err(`${nat}: 1-6 markets required`);
        if (!isStr(n.search, 60) || !phraseKey(n.search)) err(`${nat}: search text required`);
        else if (live) {
          const sk = phraseKey(n.search);
          const prev = searchOwner.get(sk);
          if (prev && prev !== e.id) err(`${nat}: search text "${n.search}" also used by ${prev}`);
          searchOwner.set(sk, String(e.id));
        }
        const lists: Array<[string, unknown]> = [['match', n.match], ['match_with_context', n.match_with_context]];
        for (const [field, list] of lists) {
          if (!strList(list, 10, 60)) { err(`${nat}: ${field} must be a list of phrases`); continue; }
          for (const p of list) {
            const toks = phraseTokens(p);
            const key = toks.join('');
            if (!toks.length || toks.length > MAX_PHRASE_TOKENS) { err(`${nat}: phrase "${p}" must have 1-${MAX_PHRASE_TOKENS} words`); continue; }
            if (toks.join(' ') !== p) err(`${nat}: phrase "${p}" must be written normalised as "${toks.join(' ')}"`);
            if (!/\d/.test(key) && toks.length < 2) err(`${nat}: phrase "${p}" is too generic (needs a digit or two words)`);
            if (toks.length === 1 && ctx.has(key)) err(`${nat}: phrase "${p}" is a brand context word`);
            if (!live) continue;
            const prev = phraseOwner.get(key);
            if (prev) err(`${nat}: phrase "${p}" conflicts with ${prev}`);
            phraseOwner.set(key, `${e.id} "${p}"`);
          }
        }
      }
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, data: raw as unknown as Dataset };
}

/** Deterministic serialisation used for checksums and publication. */
export function canonicalJson(data: Dataset): string {
  return JSON.stringify(data);
}

const MANIFEST_KEYS = new Set(['format', 'version', 'published', 'file', 'sha256', 'bytes', 'entities', 'license']);
const IMMUTABLE_FILE = /^v\d{1,12}\/aliases-[a-f0-9]{12,64}\.json$/;
const SHA256_HEX = /^[a-f0-9]{64}$/;

/** Validates an untrusted static release manifest before fetching any dataset file. */
export function validateManifest(raw: unknown): ManifestValidation {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['manifest must be an object'] };
  for (const k of extraKeys(raw, MANIFEST_KEYS)) errors.push(`unknown manifest key "${k}"`);
  if (raw.format !== DATA_FORMAT) errors.push(`manifest format must be ${DATA_FORMAT}`);
  if (!Number.isSafeInteger(raw.version) || (raw.version as number) < 1) errors.push('manifest version must be a positive integer');
  if (!isStr(raw.published, 10) || !DATE.test(raw.published)) errors.push('manifest published must be YYYY-MM-DD');
  if (!isStr(raw.file, 120) || !IMMUTABLE_FILE.test(raw.file)) errors.push('manifest file must be an immutable versioned relative path');
  if (!isStr(raw.sha256, 64) || !SHA256_HEX.test(raw.sha256)) errors.push('manifest sha256 must be 64 lower-case hex characters');
  if (!Number.isSafeInteger(raw.bytes) || (raw.bytes as number) < 2 || (raw.bytes as number) > MAX_DATASET_BYTES) {
    errors.push(`manifest bytes must be 2..${MAX_DATASET_BYTES}`);
  }
  if (!Number.isSafeInteger(raw.entities) || (raw.entities as number) < 0 || (raw.entities as number) > MAX_ENTITIES) {
    errors.push(`manifest entities must be 0..${MAX_ENTITIES}`);
  }
  if (raw.license !== 'CC0-1.0') errors.push('manifest license must be CC0-1.0');
  return errors.length ? { ok: false, errors } : { ok: true, manifest: raw as unknown as DataManifest };
}

/** Count of active reviewed entities in a dataset. */
export function reviewedCount(data: Dataset): number {
  return data.entities.filter((e) => e.status === 'reviewed').length;
}
