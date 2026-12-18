import { FEED_PAGE_BYTES } from './constants.ts';
import type { FeedEntry } from './types.ts';

// Whole entries up to the byte limit, and at least one, so a large entry still goes out.
export function pickFeedEntries(rows: readonly FeedEntry[]): FeedEntry[] {
  const picked: FeedEntry[] = [];
  let bytes = 0;

  for (const row of rows) {
    if (picked.length > 0 && bytes + row.changes.length > FEED_PAGE_BYTES) {
      break;
    }

    picked.push(row);

    bytes += row.changes.length;
  }

  return picked;
}
