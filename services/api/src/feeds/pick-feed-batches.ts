import { FEED_PAGE_BYTES } from './constants.ts';
import type { FeedEntrySize } from './types.ts';

// The batches of whole entries up to the byte limit, and at least one, so a large entry still goes
// out.
export function pickFeedBatches(sizes: readonly FeedEntrySize[]): number[] {
  const picked: number[] = [];
  let bytes = 0;

  for (const entry of sizes) {
    if (picked.length > 0 && bytes + entry.size > FEED_PAGE_BYTES) {
      break;
    }

    picked.push(entry.batch);

    bytes += entry.size;
  }

  return picked;
}
