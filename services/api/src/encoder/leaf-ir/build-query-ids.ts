import type { SpecialTokens } from './types.ts';

export const queryTokenLimit = 512;

// `[CLS] query [SEP]`, cut at the limit with the last `[SEP]` kept.
export function buildQueryIDs(special: SpecialTokens, query: readonly number[]): number[] {
  return [special.start, ...query.slice(0, queryTokenLimit - 2), special.end];
}
