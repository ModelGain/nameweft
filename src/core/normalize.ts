// Text normalisation shared by the matcher, the dataset validator and the data build.
// Tokens are runs of letters/digits in the original string; each token keeps its offsets so a
// matched name can be replaced without touching the rest of the user's query.
// Self-contained (no imports) so Node can load it directly with type stripping.

export interface Token {
  /** Normalised token text: NFKC, lower case, letters/digits only. */
  t: string;
  start: number;
  end: number;
}

const WORD = /[\p{L}\p{N}]+/gu;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

export function normToken(raw: string): string {
  return raw.normalize('NFKC').toLowerCase().replace(NON_WORD, '');
}

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(WORD)) {
    const t = normToken(m[0]);
    if (t) out.push({ t, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Key used to compare phrases: normalised tokens joined without spaces ("EOS-100 D" -> "eos100d"). */
export function phraseKey(phrase: string): string {
  return tokenize(phrase).map((x) => x.t).join('');
}

export function phraseTokens(phrase: string): string[] {
  return tokenize(phrase).map((x) => x.t);
}
