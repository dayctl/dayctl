import type { SearchField } from "./search.types";

import { normalizeSearchText } from "./searchText";

const SCORE = {
  exact: 100,
  prefix: 75,
  word: 50,
  substring: 25,
  fuzzy: 8,
} as const;

const WORD_SEPARATOR = /[^\p{L}\p{N}]+/u;

const FUZZY_MIN_LENGTH = 3;
const FUZZY_SPAN = 3;

function matchesFuzzy(value: string, token: string): boolean {
  if (token.length < FUZZY_MIN_LENGTH) return false;

  const isWordStart = (index: number) => index === 0 || !/[\p{L}\p{N}]/u.test(value[index - 1]);

  for (let start = 0; start < value.length; start += 1) {
    if (value[start] !== token[0] || !isWordStart(start)) continue;

    let end = start;
    let matched = 1;

    while (matched < token.length && end - start < token.length * FUZZY_SPAN) {
      end += 1;
      if (value[end] === token[matched]) matched += 1;
    }

    if (matched === token.length) return true;
  }

  return false;
}

function scoreToken(value: string, token: string, fuzzy: boolean): number {
  if (value === token) {
    return SCORE.exact;
  }

  if (value.startsWith(token)) {
    return SCORE.prefix;
  }

  if (value.split(WORD_SEPARATOR).includes(token)) {
    return SCORE.word;
  }

  if (value.includes(token)) {
    return SCORE.substring;
  }

  return fuzzy && matchesFuzzy(value, token) ? SCORE.fuzzy : 0;
}

export function rankSearchFields(
  fields: readonly SearchField[],
  tokens: readonly string[],
  { fuzzy = false }: { fuzzy?: boolean } = {},
): number | null {
  if (tokens.length === 0) {
    return null;
  }

  const normalizedFields = fields
    .map((field) => ({
      value: normalizeSearchText(field.value),
      weight: field.weight,
    }))
    .filter((field) => field.value.length > 0);

  let total = 0;

  for (const token of tokens) {
    let best = 0;

    for (const field of normalizedFields) {
      const score = scoreToken(field.value, token, fuzzy) * field.weight;

      best = Math.max(best, score);
    }

    if (best === 0) {
      return null;
    }

    total += best;
  }

  return total;
}
