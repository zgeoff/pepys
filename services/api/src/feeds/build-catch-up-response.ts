import { formatFeedBody } from './format-feed-body.ts';
import { formatOffset } from './format-offset.ts';
import type { FeedPage } from './types.ts';

type OpenPage = Extract<FeedPage, { kind: 'open' }>;

// The JSON list of the page's messages. Up-to-date is set only when the page reaches the tail, so
// a reader pages on until it sees it.
export function buildCatchUpResponse(page: OpenPage): Response {
  const end = page.entries.at(-1)?.batch ?? page.from;

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'stream-next-offset': formatOffset(end),
    'cache-control': 'no-store',
  };

  if (end >= page.tail) {
    headers['stream-up-to-date'] = 'true';
  }

  return new Response(formatFeedBody(page.entries), { status: 200, headers });
}

// A stream whose version is no longer current ends at the reader's own offset, with no message.
export function buildClosedResponse(ownBatch: number): Response {
  return new Response('[]', {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'stream-next-offset': formatOffset(ownBatch),
      'stream-up-to-date': 'true',
      'stream-closed': 'true',
      'cache-control': 'no-store',
    },
  });
}
