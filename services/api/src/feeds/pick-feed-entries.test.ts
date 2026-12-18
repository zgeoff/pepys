import { expect, test } from 'bun:test';
import { FEED_PAGE_BYTES } from './constants.ts';
import { pickFeedEntries } from './pick-feed-entries.ts';

test('it keeps whole entries up to the byte limit', () => {
  const half = 'x'.repeat(FEED_PAGE_BYTES / 2);

  const picked = pickFeedEntries([
    { batch: 1, changes: half },
    { batch: 2, changes: half },
    { batch: 3, changes: '[]' },
  ]);

  expect(picked.map((entry) => entry.batch)).toStrictEqual([1, 2]);
});

test('it keeps one entry that is over the limit on its own', () => {
  const picked = pickFeedEntries([
    { batch: 1, changes: 'x'.repeat(FEED_PAGE_BYTES + 1) },
    { batch: 2, changes: '[]' },
  ]);

  expect(picked.map((entry) => entry.batch)).toStrictEqual([1]);
});
