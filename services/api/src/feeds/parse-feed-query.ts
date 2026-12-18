import type { Result } from '@pepys/kit';
import { FEED_OFFSET_DIGITS } from './constants.ts';
import type { FeedQuery, FeedStart } from './types.ts';

const OFFSET_MESSAGE = `the offset is -1, now, or ${FEED_OFFSET_DIGITS} digits`;
const LIVE_MESSAGE = 'the live value is sse';

export function parseFeedQuery(params: URLSearchParams): Result<FeedQuery, string> {
  const start = parseStart(params.getAll('offset'));

  if (start === null) {
    return { ok: false, failure: OFFSET_MESSAGE };
  }

  const live = params.get('live');

  if (live !== null && live !== 'sse') {
    return { ok: false, failure: LIVE_MESSAGE };
  }

  if (live !== null && !params.has('offset')) {
    return { ok: false, failure: 'a live read needs an offset: use -1, now, or 16 digits' };
  }

  return { ok: true, value: { start, live: live === 'sse', cursor: params.get('cursor') } };
}

const offsetPattern = new RegExp(`^\\d{${FEED_OFFSET_DIGITS}}$`, 'u');

function parseStart(values: readonly string[]): FeedStart | null {
  if (values.length === 0) {
    return { kind: 'start' };
  }

  const [value] = values;

  if (values.length > 1 || value === undefined) {
    return null;
  }

  if (value === '-1') {
    return { kind: 'start' };
  }

  if (value === 'now') {
    return { kind: 'now' };
  }

  if (!offsetPattern.test(value) || !Number.isSafeInteger(Number(value))) {
    return null;
  }

  return { kind: 'at', batch: Number(value) };
}
