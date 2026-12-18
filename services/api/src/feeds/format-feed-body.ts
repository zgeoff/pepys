import type { FeedEntry } from './types.ts';

// The messages of each entry, joined in one JSON list. Each entry holds a JSON list already.
export function formatFeedBody(entries: readonly FeedEntry[]): string {
  const inner = entries
    .map((entry) => entry.changes.trim().slice(1, -1).trim())
    .filter((messages) => messages !== '');

  return `[${inner.join(',')}]`;
}
