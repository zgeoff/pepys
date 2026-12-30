import type { SpecialTokens } from './types.ts';

interface RecordTokens {
  special: SpecialTokens;
  title: readonly number[];
  body: readonly number[];
}

export const recordTokenLimit = 256;

// `[CLS] title [SEP] body [SEP]`, within the limit: the body gives way first, then the title.
export function buildRecordIDs(tokens: RecordTokens): number[] {
  const room = recordTokenLimit - 3;
  const title = tokens.title.slice(0, room);
  const body = tokens.body.slice(0, room - title.length);
  const special = tokens.special;

  return [special.start, ...title, special.end, ...body, special.end];
}
