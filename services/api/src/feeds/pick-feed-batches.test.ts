import { expect, test } from 'bun:test';
import { FEED_PAGE_BYTES } from './constants.ts';
import { pickFeedBatches } from './pick-feed-batches.ts';

test('it keeps whole entries up to the byte limit', () => {
  const half = FEED_PAGE_BYTES / 2;

  const picked = pickFeedBatches([
    { batch: 1, size: half },
    { batch: 2, size: half },
    { batch: 3, size: 2 },
  ]);

  expect(picked).toStrictEqual([1, 2]);
});

test('it keeps one entry that is over the limit on its own', () => {
  const picked = pickFeedBatches([
    { batch: 1, size: FEED_PAGE_BYTES + 1 },
    { batch: 2, size: 2 },
  ]);

  expect(picked).toStrictEqual([1]);
});
