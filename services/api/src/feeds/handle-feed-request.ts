import type { ConsumerDeclaration } from '@pepys/kit';
import { match } from 'ts-pattern';
import type { QueryContext } from '../queries/types.ts';
import { buildCatchUpResponse, buildClosedResponse } from './build-catch-up-response.ts';
import { buildCursor } from './build-cursor.ts';
import { formatControlEvent } from './format-control-event.ts';
import { formatOffset } from './format-offset.ts';
import { parseFeedQuery } from './parse-feed-query.ts';
import { readFeedPage } from './read-feed-page.ts';
import { readFeedVersion } from './read-feed-version.ts';
import { streamFeedEvents } from './stream-feed-events.ts';
import type { FeedPage, FeedQuery, FeedRuntime } from './types.ts';

const feedFailure = 'the /rpc/feeds read failed';

type FeedErrorLog = (message: string, error: unknown) => void;

// The answer to a request for `/rpc/feeds/<consumer>[/<version>]`: the consumer's path sends the
// reader to the current stream, and a stream path reads that stream. A store error is logged, and
// the reader gets a bare 500, as on /rpc.
export async function handleFeedRequest(
  request: Request,
  context: QueryContext,
  runtime: FeedRuntime,
  logError: FeedErrorLog,
): Promise<Response> {
  try {
    return await answerFeedRequest(request, context, { ...runtime, logError });
  } catch (error) {
    logError(feedFailure, error);

    return buildTextResponse(500, 'Internal Server Error');
  }
}

const feedPrefix = '/rpc/feeds/';

type FeedHandlerRuntime = FeedRuntime & { logError: FeedErrorLog };

async function answerFeedRequest(
  request: Request,
  context: QueryContext,
  runtime: FeedHandlerRuntime,
): Promise<Response> {
  const url = new URL(request.url);

  const segments = url.pathname.slice(feedPrefix.length).split('/');
  const [name, version, ...rest] = segments.map((segment) => decodeSegment(segment));
  const consumer = context.deployment.consumers.find((candidate) => candidate.name === name);

  if (
    consumer === undefined ||
    !context.deployment.feeds.includes(consumer.name) ||
    rest.length > 0 ||
    version === ''
  ) {
    return buildTextResponse(404, 'no feed has this name');
  }

  if (request.method !== 'GET') {
    return buildTextResponse(405, 'a feed accepts only GET', { allow: 'GET' });
  }

  if (version === undefined) {
    return redirectToCurrent(url, context, consumer);
  }

  const query = parseFeedQuery(url.searchParams);

  if (!query.ok) {
    return buildTextResponse(400, query.failure);
  }

  const read = await readFeedPage(context.store, { consumer, version, start: query.value.start });

  if (!read.ok) {
    return buildUnavailableResponse(consumer);
  }

  return answerPage(request, { runtime, context, consumer, version }, query.value, read.value);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function buildTextResponse(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain', 'x-content-type-options': 'nosniff', ...headers },
  });
}

async function redirectToCurrent(
  url: URL,
  context: QueryContext,
  consumer: ConsumerDeclaration,
): Promise<Response> {
  const result = await context.store.withConsumers([consumer], (db, call) =>
    readFeedVersion(db, consumer.name, call.attached[consumer.name]?.version),
  );

  if (!result.ok || result.value === null) {
    return buildUnavailableResponse(consumer);
  }

  return new Response(null, {
    status: 307,
    headers: { location: `${url.pathname}/${encodeURIComponent(result.value)}${url.search}` },
  });
}

function buildUnavailableResponse(consumer: ConsumerDeclaration): Response {
  return buildTextResponse(503, `the consumer ${consumer.name} has no current version`);
}

interface FeedStreamTarget {
  runtime: FeedHandlerRuntime;
  context: QueryContext;
  consumer: ConsumerDeclaration;
  version: string;
}

function answerPage(
  request: Request,
  target: FeedStreamTarget,
  query: FeedQuery,
  page: FeedPage,
): Response {
  const ownBatch = query.start.kind === 'at' ? query.start.batch : 0;

  return match(page)
    .with({ kind: 'closed' }, () => buildClosedAnswer(query, ownBatch))
    .with({ kind: 'open' }, (open) => {
      if (open.from > open.tail) {
        return buildTextResponse(
          410,
          `the offset ${formatOffset(open.from)} is past the tail ${formatOffset(open.tail)}`,
        );
      }

      return query.live
        ? buildLiveResponse(request, target, query, open)
        : buildCatchUpResponse(open);
    })
    .exhaustive();
}

function buildClosedAnswer(query: FeedQuery, ownBatch: number): Response {
  if (!query.live) {
    return buildClosedResponse(ownBatch);
  }

  return buildEventResponse(
    formatControlEvent({ batch: ownBatch, upToDate: true, closed: true, cursor: '' }),
  );
}

function buildEventResponse(body: string | ReadableStream<Uint8Array>): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function buildLiveResponse(
  request: Request,
  target: FeedStreamTarget,
  query: FeedQuery,
  first: Extract<FeedPage, { kind: 'open' }>,
): Response {
  const events = streamFeedEvents({
    store: target.context.store,
    clock: target.runtime.clock,
    consumer: target.consumer,
    version: target.version,
    cursor: buildCursor(query.cursor, target.runtime.clock.now(), Math.random()),
    first,
    signal: AbortSignal.any([request.signal, target.runtime.stopped]),
  });

  return buildEventResponse(toEventStream(events, target.runtime.logError));
}

const textEncoder = new TextEncoder();

// Reads the next event only when the connection can take it, and ends the generator when the
// client cancels. A store error ends the read after the events already sent, and is logged: the
// reader reconnects from the offset it reached.
function toEventStream(
  events: AsyncGenerator<string>,
  logError: FeedErrorLog,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      let next: IteratorResult<string>;

      try {
        next = await events.next();
      } catch (error) {
        logError(feedFailure, error);

        controller.close();

        return;
      }

      if (next.done === true) {
        controller.close();
      } else {
        controller.enqueue(textEncoder.encode(next.value));
      }
    },
    cancel: async () => {
      await events.return(undefined);
    },
  });
}
