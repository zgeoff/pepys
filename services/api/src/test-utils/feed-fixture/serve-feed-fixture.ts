import { formatOffset } from '../../feeds/format-offset.ts';
import { createFixtureStream } from './create-fixture-stream.ts';
import type { FixtureStream } from './create-fixture-stream.ts';

interface FeedFixture {
  url: string;
  stop: () => Promise<void>;
}

// A server on the paths that the conformance tests use. Every read goes through the production
// feed route. A PUT or POST is a fixture only: each test makes and fills its stream that way, and
// no production route takes either.
export function serveFeedFixture(): FeedFixture {
  const streams = new Map<string, FixtureStream>();

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    idleTimeout: 0,
    fetch: (request) => answerRequest(streams, request),
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    stop: async () => {
      await server.stop(true);
      await Promise.all([...streams.values()].map((stream) => stream.close()));
    },
  };
}

async function answerRequest(
  streams: Map<string, FixtureStream>,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);

  const stream = streams.get(url.pathname);

  if (request.method === 'PUT') {
    return stream === undefined
      ? createStream(streams, url.pathname, request)
      : buildExistingAnswer(stream, request);
  }

  if (stream === undefined) {
    return new Response('stream not found', { status: 404 });
  }

  if (request.method === 'POST') {
    return appendToStream(stream, request);
  }

  if (request.method === 'DELETE') {
    streams.delete(url.pathname);

    await stream.close();

    return new Response(null, { status: 204 });
  }

  return stream.read(
    new Request(`http://fixture/rpc/feeds/harbour_vessel/v1${url.search}`, {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
    }),
  );
}

const defaultContentType = 'application/octet-stream';

async function createStream(
  streams: Map<string, FixtureStream>,
  path: string,
  request: Request,
): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? defaultContentType;

  if (toMediaType(contentType) !== 'application/json') {
    return new Response('the fixture holds JSON streams only', { status: 415 });
  }

  const text = await request.text();

  const messages = parseMessages(text, { allowEmpty: true });

  if (!messages.ok) {
    return new Response(messages.failure, { status: 400 });
  }

  const stream = await createFixtureStream(contentType);

  streams.set(path, stream);

  const tail = messages.value.length > 0 ? await stream.append(messages.value) : 0;

  return new Response(null, {
    status: 201,
    headers: { location: request.url, 'content-type': contentType, ...buildOffsetHeader(tail) },
  });
}

function toMediaType(contentType: string): string {
  return (contentType.split(';')[0] ?? '').trim().toLowerCase();
}

interface ParseOptions {
  allowEmpty: boolean;
}

type ParsedMessages = { ok: true; value: readonly unknown[] } | { ok: false; failure: string };

// A JSON array holds one message for each element, and any other JSON value is one message.
function parseMessages(text: string, options: ParseOptions): ParsedMessages {
  if (text.trim() === '') {
    return options.allowEmpty
      ? { ok: true, value: [] }
      : { ok: false, failure: 'an append needs a body' };
  }

  let body: unknown;

  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, failure: 'the body is not JSON' };
  }

  if (!Array.isArray(body)) {
    return { ok: true, value: [body] };
  }

  if (body.length === 0 && !options.allowEmpty) {
    return { ok: false, failure: 'an append of an empty array adds nothing' };
  }

  return { ok: true, value: body };
}

function buildOffsetHeader(batch: number): Record<string, string> {
  return { 'stream-next-offset': formatOffset(batch) };
}

function buildExistingAnswer(stream: FixtureStream, request: Request): Response {
  const contentType = request.headers.get('content-type') ?? defaultContentType;

  return toMediaType(contentType) === toMediaType(stream.contentType)
    ? new Response(null, { status: 200, headers: { 'content-type': stream.contentType } })
    : new Response('the stream has another content type', { status: 409 });
}

async function appendToStream(stream: FixtureStream, request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type');

  if (contentType === null || toMediaType(contentType) !== toMediaType(stream.contentType)) {
    return new Response('the content type differs from the stream', { status: 409 });
  }

  const text = await request.text();

  const messages = parseMessages(text, { allowEmpty: false });

  if (!messages.ok) {
    return new Response(messages.failure, { status: 400 });
  }

  const tail = await stream.append(messages.value);

  return new Response(null, { status: 204, headers: buildOffsetHeader(tail) });
}
