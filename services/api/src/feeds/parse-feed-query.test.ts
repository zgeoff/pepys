import { expect, test } from 'bun:test';
import { parseFeedQuery } from './parse-feed-query.ts';
import type { FeedQuery } from './types.ts';

test.each<[string, string, FeedQuery]>([
  ['no query', '', { start: { kind: 'start' }, live: false, cursor: null }],
  ['-1', 'offset=-1', { start: { kind: 'start' }, live: false, cursor: null }],
  ['now', 'offset=now', { start: { kind: 'now' }, live: false, cursor: null }],
  [
    'an offset of 16 digits',
    'offset=0000000000000412',
    { start: { kind: 'at', batch: 412 }, live: false, cursor: null },
  ],
  [
    'a live read with a cursor',
    'offset=now&live=sse&cursor=77',
    { start: { kind: 'now' }, live: true, cursor: '77' },
  ],
  [
    'an unknown parameter',
    'offset=-1&colour=red',
    { start: { kind: 'start' }, live: false, cursor: null },
  ],
])('#parseFeedQuery accepts %s', (_title, query, expected) => {
  expect(parseFeedQuery(new URLSearchParams(query))).toStrictEqual({ ok: true, value: expected });
});

test.each([
  ['an offset of 15 digits', 'offset=000000000000412'],
  ['an offset with a sign', 'offset=%2B000000000000412'],
  ['an empty offset', 'offset='],
  ['two offsets', 'offset=-1&offset=-1'],
  ['long-poll as the live value', 'offset=-1&live=long-poll'],
  ['a live read with no offset', 'live=sse'],
])('#parseFeedQuery refuses %s', (_title, query) => {
  expect(parseFeedQuery(new URLSearchParams(query)).ok).toBeFalse();
});
