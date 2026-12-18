import type { ConsumerDeclaration, StoreReader } from '@pepys/kit';
import type { Clock } from '@zgeoff/std';
import { FEED_CONNECTION_MS, FEED_KEEP_ALIVE_MS, FEED_POLL_MS } from './constants.ts';
import { formatControlEvent } from './format-control-event.ts';
import { formatDataEvent } from './format-data-event.ts';
import { readFeedPage } from './read-feed-page.ts';
import type { FeedPage } from './types.ts';

interface FeedStream {
  store: StoreReader;
  clock: Clock;
  consumer: ConsumerDeclaration;
  version: string;
  cursor: string;

  // the first page, which the route read to answer the request
  first: Extract<FeedPage, { kind: 'open' }>;

  // aborts when the client goes or the server stops
  signal: AbortSignal;
}

// The events of a live read: each new entry as a data event with a control event after it, a
// control event on reaching the tail, and one each keep-alive period while the feed is quiet. It
// ends when the stream closes, at the connection's time limit, or on abort.
export async function* streamFeedEvents(stream: FeedStream): AsyncGenerator<string> {
  const startedAtMs = stream.clock.now();
  let lastEventAtMs = startedAtMs;
  let announced = false;
  let page = stream.first;
  let after = page.from;

  while (!stream.signal.aborted) {
    if (page.entries.length > 0) {
      yield formatDataEvent(page.entries);
      after = page.entries.at(-1)?.batch ?? after;
    }

    const caughtUp = after >= page.tail;
    const isQuiet = stream.clock.now() - lastEventAtMs >= FEED_KEEP_ALIVE_MS;

    if (page.entries.length > 0 || (caughtUp && (!announced || isQuiet))) {
      yield formatControlEvent({
        batch: after,
        upToDate: caughtUp,
        closed: false,
        cursor: stream.cursor,
      });

      lastEventAtMs = stream.clock.now();
      announced ||= caughtUp;
    }

    if (caughtUp) {
      if (stream.clock.now() - startedAtMs >= FEED_CONNECTION_MS) {
        return;
      }

      await stream.clock.sleep(FEED_POLL_MS, stream.signal);
    }

    if (stream.signal.aborted) {
      return;
    }

    const next = await readFeedPage(stream.store, {
      consumer: stream.consumer,
      version: stream.version,
      start: { kind: 'at', batch: after },
    });

    // a consumer with no current version ends the read, and the reader's next request says why
    if (!next.ok) {
      return;
    }

    if (next.value.kind === 'closed') {
      yield formatControlEvent({ batch: after, upToDate: true, closed: true, cursor: '' });

      return;
    }

    // the log is shorter than the reader's offset, so it was restored: the reader asks again
    if (next.value.tail < after) {
      return;
    }

    page = next.value;
  }
}
