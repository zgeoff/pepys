import { formatFeedBody } from './format-feed-body.ts';
import type { FeedEntry } from './types.ts';

// Each line of the payload gets a data field of its own, so a line break in it can never end the
// event early. An SSE reader drops one space after the colon, so a line that starts with a space
// gets one more.
export function formatDataEvent(entries: readonly FeedEntry[]): string {
  const lines = formatFeedBody(entries)
    .split(/\r\n|\r|\n/u)
    .map((line) => `data:${line.startsWith(' ') ? ` ${line}` : line}`);

  return `event: data\n${lines.join('\n')}\n\n`;
}
