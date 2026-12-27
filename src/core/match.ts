// Deterministic, local name matching. No fuzzy or numeric inference: a name is detected only
// when one of its curated phrases appears as whole tokens in the query. A match is rejected
// when the next token could turn it into a different model (X7 -> X7 i, 200D -> 200D II).
import type { AliasName, Brand, Dataset, Entity } from './dataset.ts';
import { MAX_PHRASE_TOKENS } from './dataset.ts';
import { phraseKey, tokenize, type Token } from './normalize.ts';

/** Words or single characters that commonly mark a different variant of a model. */
export const VARIANT_SUFFIXES = new Set([
  'ii', 'iii', 'iv', 'vi', 'vii',
  'mark', 'mk', 'mkii', 'mkiii', 'mkiv', 'mk2', 'mk3', 'mk4', 'markii', 'markiii', 'markiv',
  'plus', 'pro', 'ultra', 'lite', 'mini', 'neo',
]);

interface Hit { entity: Entity; name: number; needsContext: boolean }

export interface Compiled {
  data: Dataset;
  phrases: Map<string, Hit>;
  brands: Map<string, Brand>;
  entities: Map<string, Entity>;
}

export interface Span { start: number; end: number }
export interface Option {
  entity: Entity;
  /** Primary (first) matched name index. */
  name: number;
  /** All distinct name indices of this entity present in the query. */
  matchedNames: number[];
  spans: Span[];
}

export type MatchResult =
  | { status: 'none' }
  | { status: 'match'; option: Option }
  | { status: 'ambiguous'; options: Option[] };

export function compile(data: Dataset): Compiled {
  const phrases = new Map<string, Hit>();
  const entities = new Map<string, Entity>();
  for (const e of data.entities) {
    entities.set(e.id, e);
    if (e.status !== 'reviewed') continue;
    e.names.forEach((n, i) => {
      for (const p of n.match) phrases.set(phraseKey(p), { entity: e, name: i, needsContext: false });
      for (const p of n.match_with_context) phrases.set(phraseKey(p), { entity: e, name: i, needsContext: true });
    });
  }
  return { data, phrases, brands: new Map(data.brands.map((b) => [b.id, b])), entities };
}

function variantFollows(tokens: Token[], j: number): boolean {
  const next = tokens[j];
  return !!next && (next.t.length === 1 || VARIANT_SUFFIXES.has(next.t));
}

export function matchQuery(c: Compiled, query: string): MatchResult {
  const tokens = tokenize(query.slice(0, 500));
  const present = new Set(tokens.map((t) => t.t));
  const found: Array<{ i: number; j: number; hit: Hit }> = [];
  for (let i = 0; i < tokens.length; i++) {
    let key = '';
    for (let j = i + 1; j <= Math.min(tokens.length, i + MAX_PHRASE_TOKENS); j++) {
      key += tokens[j - 1]!.t;
      const hit = c.phrases.get(key);
      if (!hit) continue;
      if (variantFollows(tokens, j)) continue;
      if (hit.needsContext && ![...(c.brands.get(hit.entity.brand)?.context ?? [])].some((w) => present.has(w))) continue;
      found.push({ i, j, hit });
    }
  }
  // Longest match first, then digit-bearing specific designators over plain words, then leftmost.
  const hasDigit = (f: { i: number; j: number }) => {
    for (let k = f.i; k < f.j; k++) if (/\d/.test(tokens[k]!.t)) return 1;
    return 0;
  };
  found.sort((a, b) => (b.j - b.i) - (a.j - a.i) || hasDigit(b) - hasDigit(a) || a.i - b.i);
  const used = new Array<boolean>(tokens.length).fill(false);
  const byEntity = new Map<string, Option>();
  for (const f of found) {
    let free = true;
    for (let k = f.i; k < f.j; k++) if (used[k]) free = false;
    if (!free) continue;
    for (let k = f.i; k < f.j; k++) used[k] = true;
    const span = { start: tokens[f.i]!.start, end: tokens[f.j - 1]!.end };
    const opt = byEntity.get(f.hit.entity.id);
    if (opt) {
      opt.spans.push(span);
      if (!opt.matchedNames.includes(f.hit.name)) opt.matchedNames.push(f.hit.name);
    } else {
      byEntity.set(f.hit.entity.id, { entity: f.hit.entity, name: f.hit.name, matchedNames: [f.hit.name], spans: [span] });
    }
  }
  const options = [...byEntity.values()].map((o) => ({ ...o, spans: o.spans.sort((a, b) => a.start - b.start) }))
    .sort((a, b) => a.spans[0]!.start - b.spans[0]!.start);
  if (options.length === 0) return { status: 'none' };
  if (options.length === 1) return { status: 'match', option: options[0]! };
  return { status: 'ambiguous', options };
}

/** Other names of the matched entity, in data order, that are not already present in the query. */
export function alternatives(opt: Option): Array<{ index: number; name: AliasName }> {
  const matchedIndices = new Set(opt.matchedNames);
  const matchedSearchKeys = new Set(
    opt.matchedNames.map((idx) => phraseKey(opt.entity.names[idx]!.search))
  );
  return opt.entity.names
    .map((name, index) => ({ index, name }))
    .filter((a) => !matchedIndices.has(a.index) && !matchedSearchKeys.has(phraseKey(a.name.search)));
}

/**
 * Replaces the matched name in the query with another name of the same entity. The rest of the
 * query is kept as typed; repeated mentions of the same entity are removed. If the result would
 * lose all brand context, the brand name is prefixed to the inserted text.
 */
export function alternateQuery(c: Compiled, query: string, opt: Option, target: number): string {
  const name = opt.entity.names[target];
  if (!name) throw new Error('unknown alternative');
  const brand = c.brands.get(opt.entity.brand);
  let rest = '';
  let last = 0;
  const marker = '\u0000';
  opt.spans.forEach((s, k) => {
    rest += query.slice(last, s.start) + (k === 0 ? marker : '');
    last = s.end;
  });
  rest += query.slice(last);
  const remaining = new Set(tokenize(rest.replace(marker, ' ')).map((t) => t.t));
  const hasContext = (brand?.context ?? []).some((w) => remaining.has(w)) || tokenize(name.search).some((t) => brand?.context.includes(t.t));
  const insert = hasContext || !brand ? name.search : `${brand.name} ${name.search}`;
  return rest.replace(marker, insert).replace(/\s+/g, ' ').trim();
}

/** Display label for an entity: all names joined, e.g. "EOS Kiss X7 / EOS Rebel SL1 / EOS 100D". */
export function entityLabel(e: Entity): string {
  return e.names.map((n) => n.name).join(' / ');
}

/** Manual lookup for the popup: exact matches first, then brand/name prefix or token matches. */
export function lookup(c: Compiled, text: string, limit = 8): Entity[] {
  const key = phraseKey(text);
  const queryTokens = tokenize(text).map((t) => t.t);
  if (key.length < 2 || queryTokens.length === 0) return [];
  const exact = matchQuery(c, text);
  const hits: Entity[] =
    exact.status === 'match'
      ? [exact.option.entity]
      : exact.status === 'ambiguous'
        ? exact.options.map((o) => o.entity)
        : [];
  const seen = new Set(hits.map((e) => e.id));

  // Pass 2: exact phraseKey match against any display/search/trigger phrase (ignoring context requirement).
  for (const e of c.data.entities) {
    if (e.status !== 'reviewed' || seen.has(e.id)) continue;
    if (
      e.names.some((n) =>
        [n.name, n.search, ...n.match, ...n.match_with_context].some((p) => phraseKey(p) === key)
      )
    ) {
      hits.push(e);
      seen.add(e.id);
    }
  }

  // Pass 3: manual popup convenience — match entities where every typed token matches a prefix
  // of the brand, category, or any official alias name token (never used by automatic eBay matcher).
  if (hits.length < limit) {
    for (const e of c.data.entities) {
      if (e.status !== 'reviewed' || seen.has(e.id)) continue;
      const brand = c.brands.get(e.brand);
      const haystackTokens = new Set<string>([
        ...(brand ? tokenize(brand.name).map((t) => t.t) : []),
        ...(brand?.context ?? []),
        ...e.names.flatMap((n) => [
          ...tokenize(n.name).map((t) => t.t),
          ...tokenize(n.search).map((t) => t.t),
          ...n.match.flatMap((p) => tokenize(p).map((t) => t.t)),
          ...n.match_with_context.flatMap((p) => tokenize(p).map((t) => t.t)),
        ]),
      ]);
      const haystackList = [...haystackTokens];
      const allMatch = queryTokens.every((qt) =>
        haystackTokens.has(qt) || (qt.length >= 2 && haystackList.some((ht) => ht.startsWith(qt)))
      );
      if (allMatch) {
        hits.push(e);
        seen.add(e.id);
        if (hits.length >= limit) break;
      }
    }
  }
  return hits.slice(0, limit);
}
