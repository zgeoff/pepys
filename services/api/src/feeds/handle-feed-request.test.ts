import { expect, onTestFinished, test } from 'bun:test';
import { runClockUntil } from '@zgeoff/testing/clock';
import { z } from 'zod';
import { buildVesselInsert } from '../test-utils/feeds/build-vessel-insert.ts';
import { readEventStream } from '../test-utils/feeds/read-event-stream.ts';
import type { EventStreamReader } from '../test-utils/feeds/read-event-stream.ts';
import { startFeedApp } from '../test-utils/feeds/start-feed-app.ts';

async function setupTest() {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const feed = await startFeedApp(stack);

  return {
    ...feed,

    // the next event of a live read: the fake clock runs until it arrives
    readEvent: async (events: EventStreamReader): Promise<string | null | undefined> => {
      let event: string | null | undefined;

      const pending = (async () => {
        event = await events.next();
      })();

      // an event already queued arrives within a few turns, before the clock has to move
      for (let turn = 0; turn < 3; turn += 1) {
        await new Promise<void>((resolve) => {
          setImmediate(resolve);
        });
      }

      await runClockUntil(feed.clock, () => event !== undefined, { maxMs: 120_000 });
      await pending;

      return event;
    },
  };
}

test('it answers 404 for a consumer that is not in feeds, and for a name no consumer has', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const answers = [
    await ctx.get('/rpc/feeds/harbour_voyage'),
    await ctx.get('/rpc/feeds/nothing_here/v1?offset=-1'),
    await ctx.get('/rpc/feeds/harbour_vessel/v1/extra'),
  ];

  expect(answers.map((answer) => answer.status)).toStrictEqual([404, 404, 404]);
});

test('it answers 503 for a consumer in feeds with no current version', async () => {
  const ctx = await setupTest();

  const answers = [
    await ctx.get('/rpc/feeds/harbour_vessel'),
    await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=-1'),
  ];

  expect(answers.map((answer) => answer.status)).toStrictEqual([503, 503]);
});

test('it sends the consumer path to the current stream with a 307', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel');

  expect({ status: answer.status, location: answer.headers.get('location') }).toStrictEqual({
    status: 307,
    location: '/rpc/feeds/harbour_vessel/v1',
  });
});

test('it closes saved cursors when the host replays the same build into a new database', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1', generation: 2 });
  await ctx.makeCurrent('v1');

  const current = await ctx.get('/rpc/feeds/harbour_vessel');
  const original = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=0000000000000001');
  const earlier = await ctx.get('/rpc/feeds/harbour_vessel/v1.1?offset=-1');
  const rebuilt = await ctx.get('/rpc/feeds/harbour_vessel/v1.2?offset=-1');

  expect({
    location: current.headers.get('location'),
    original: original.headers.get('stream-closed'),
    earlier: earlier.headers.get('stream-closed'),
    rebuilt: rebuilt.headers.get('stream-next-offset'),
  }).toStrictEqual({
    location: '/rpc/feeds/harbour_vessel/v1.2',
    original: 'true',
    earlier: 'true',
    rebuilt: '0000000000000000',
  });
});

test.each([
  ['a stream whose version is not current', 'v1', 'v2'],
  ['a stream that never existed', 'v1', 'never'],
])(
  'it answers %s with no messages, the reader offset and a closed stream',
  async (_title, current, asked) => {
    const ctx = await setupTest();

    await ctx.seedVersion({
      version: current,
      entries: [{ batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] }],
    });

    await ctx.makeCurrent(current);

    const answer = await ctx.get(`/rpc/feeds/harbour_vessel/${asked}?offset=0000000000000007`);

    expect({
      status: answer.status,
      body: await answer.json(),
      offset: answer.headers.get('stream-next-offset'),
      closed: answer.headers.get('stream-closed'),
    }).toStrictEqual({ status: 200, body: [], offset: '0000000000000007', closed: 'true' });
  },
);

test('it answers 410 for an offset past the tail', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: [{ batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] }],
  });

  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=0000000000000002');

  expect(answer.status).toBe(410);
});

test.each([
  ['an offset of the wrong length', 'offset=12', /16 digits/u],
  ['an offset with a comma', 'offset=000000000000001,', /16 digits/u],
  ['an offset above the largest safe integer', 'offset=9999999999999999', /16 digits/u],
  ['an empty offset', 'offset=', /16 digits/u],
  ['two offsets', 'offset=-1&offset=-1', /16 digits/u],
  ['long-poll as the live value', 'offset=-1&live=long-poll', /sse/u],
  ['a live read with no offset', 'live=sse', /needs an offset/u],
])('it answers 400 for %s, and names what it accepts', async (_title, query, message) => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const answer = await ctx.get(`/rpc/feeds/harbour_vessel/v1?${query}`);

  expect({ status: answer.status, text: await answer.text() }).toStrictEqual({
    status: 400,
    text: expect.stringMatching(message),
  });
});

test.each(['PUT', 'POST', 'DELETE'])('it answers 405 for %s on a stream', async (method) => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1', {
    method,
    body: method === 'DELETE' ? undefined : '[]',
  });

  expect(answer.status).toBe(405);
});

test('it rebuilds exactly the rows of the consumer file from the messages read from -1', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    rows: [
      { id: 'harbour:vessel:7', name: 'Tern II' },
      { id: 'harbour:vessel:9', name: 'Gull' },
    ],
    entries: [
      {
        batch: 1,
        messages: [
          buildVesselInsert('harbour:vessel:7', 'Tern'),
          buildVesselInsert('harbour:vessel:8', 'Petrel'),
        ],
      },
      {
        batch: 2,
        messages: [
          { ...buildVesselInsert('harbour:vessel:7', 'Tern II'), headers: { operation: 'update' } },
          {
            type: 'harbour_vessel',
            key: JSON.stringify(['harbour:vessel:8']),
            headers: { operation: 'delete' },
          },
        ],
      },
      { batch: 3, messages: [buildVesselInsert('harbour:vessel:9', 'Gull')] },
    ],
  });

  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=-1');
  const body: unknown = await answer.json();

  const value = z.object({ id: z.string(), name: z.string() });

  const messageSchema = z.object({
    key: z.string(),
    value: value.optional(),
    headers: z.object({ operation: z.string() }),
  });

  const messages = z.array(messageSchema).parse(body);

  const copy = new Map<string, string>();

  for (const message of messages) {
    if (message.headers.operation === 'delete') {
      copy.delete(message.key);
    } else if (message.value !== undefined) {
      copy.set(message.key, message.value.name);
    }
  }

  expect({
    status: answer.status,
    contentType: answer.headers.get('content-type'),
    offset: answer.headers.get('stream-next-offset'),
    upToDate: answer.headers.get('stream-up-to-date'),
    copy: [...copy.entries()].toSorted((left, right) => left[0].localeCompare(right[0])),
  }).toStrictEqual({
    status: 200,
    contentType: 'application/json',
    offset: '0000000000000003',
    upToDate: 'true',
    copy: [
      ['["harbour:vessel:7"]', 'Tern II'],
      ['["harbour:vessel:9"]', 'Gull'],
    ],
  });
});

test('it reads a long log in pages that the reader follows by Stream-Next-Offset', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: Array.from({ length: 250 }, (_unused, index) => ({
      batch: index + 1,
      messages: [buildVesselInsert(`harbour:vessel:${index + 1}`, 'Tern')],
    })),
  });

  await ctx.makeCurrent('v1');

  const pages: { count: number; offset: string | null; upToDate: string | null }[] = [];
  let offset = '-1';

  while (pages.at(-1)?.upToDate !== 'true') {
    const answer = await ctx.get(`/rpc/feeds/harbour_vessel/v1?offset=${offset}`);
    const body: unknown = await answer.json();

    const messages = z.array(z.unknown()).parse(body);

    offset = answer.headers.get('stream-next-offset') ?? '';

    pages.push({
      count: messages.length,
      offset,
      upToDate: answer.headers.get('stream-up-to-date'),
    });
  }

  expect(pages).toStrictEqual([
    { count: 100, offset: '0000000000000100', upToDate: null },
    { count: 100, offset: '0000000000000200', upToDate: null },
    { count: 50, offset: '0000000000000250', upToDate: 'true' },
  ]);
});

test('it reads only the entries after the offset a reader gives', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: [
      { batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] },
      { batch: 2, messages: [buildVesselInsert('harbour:vessel:8', 'Petrel')] },
    ],
  });

  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=0000000000000001');
  const messages = await answer.json();

  expect(messages).toStrictEqual([buildVesselInsert('harbour:vessel:8', 'Petrel')]);
});

test('it answers offset=now with no messages and the tail as the next offset', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: [
      { batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] },
      { batch: 2, messages: [buildVesselInsert('harbour:vessel:8', 'Petrel')] },
    ],
  });

  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=now');

  expect({
    body: await answer.json(),
    offset: answer.headers.get('stream-next-offset'),
    upToDate: answer.headers.get('stream-up-to-date'),
  }).toStrictEqual({ body: [], offset: '0000000000000002', upToDate: 'true' });
});

test('it sends a live reader the entries it has, then the entry the host commits within 2 seconds', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: [{ batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] }],
  });

  await ctx.makeCurrent('v1');

  const response = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=-1&live=sse');

  const events = readEventStream(response);
  const first = [await ctx.readEvent(events), await ctx.readEvent(events)];

  await ctx.appendEntry('v1', {
    batch: 2,
    messages: [buildVesselInsert('harbour:vessel:8', 'Petrel')],
  });

  const startedAtMs = ctx.clock.now();
  const second = [await ctx.readEvent(events), await ctx.readEvent(events)];

  expect({
    contentType: response.headers.get('content-type'),
    first,
    second,
    waitedMs: ctx.clock.now() - startedAtMs,
  }).toStrictEqual({
    contentType: 'text/event-stream',
    first: [
      `event: data\ndata:[${JSON.stringify(buildVesselInsert('harbour:vessel:7', 'Tern'))}]`,
      expect.stringMatching(
        /^event: control\ndata:\{"streamNextOffset":"0000000000000001","streamCursor":"\d+","upToDate":true\}$/u,
      ),
    ],
    second: [
      `event: data\ndata:[${JSON.stringify(buildVesselInsert('harbour:vessel:8', 'Petrel'))}]`,
      expect.stringMatching(
        /^event: control\ndata:\{"streamNextOffset":"0000000000000002","streamCursor":"\d+","upToDate":true\}$/u,
      ),
    ],
    waitedMs: 1000,
  });
});

test('it sends a keep-alive control event to a quiet live reader every 15 seconds', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const live = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=now&live=sse');

  const events = readEventStream(live);

  await ctx.readEvent(events);

  const startedAtMs = ctx.clock.now();

  const keepAlive = await ctx.readEvent(events);

  expect({ keepAlive, waitedMs: ctx.clock.now() - startedAtMs }).toStrictEqual({
    keepAlive: expect.stringMatching(
      /^event: control\ndata:\{"streamNextOffset":"0000000000000000","streamCursor":"\d+","upToDate":true\}$/u,
    ),
    waitedMs: 15_000,
  });
});

test('it closes the stream when the host swaps in a new version, and sends the reader to the new one', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({
    version: 'v1',
    entries: [{ batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] }],
  });

  await ctx.makeCurrent('v1');

  const live = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=0000000000000001&live=sse');

  const events = readEventStream(live);

  await ctx.readEvent(events);

  await ctx.seedVersion({
    version: 'v2',
    entries: [
      { batch: 1, messages: [buildVesselInsert('harbour:vessel:7', 'Tern')] },
      { batch: 2, messages: [buildVesselInsert('harbour:vessel:8', 'Petrel')] },
    ],
  });

  await ctx.makeCurrent('v2');

  const closing = await ctx.readEvent(events);
  const end = await ctx.readEvent(events);
  const next = await ctx.get('/rpc/feeds/harbour_vessel');

  const location = next.headers.get('location') ?? '';

  const restart = await ctx.get(`${location}?offset=-1`);
  const restartBody: unknown = await restart.json();

  const restarted = z.array(z.unknown()).parse(restartBody);

  expect({
    closing,
    end,
    location,
    restarted: restarted.length,
  }).toStrictEqual({
    closing: expect.stringMatching(
      /^event: control\ndata:\{"streamNextOffset":"0000000000000001","streamClosed":true,"upToDate":true\}$/u,
    ),
    end: null,
    location: '/rpc/feeds/harbour_vessel/v2',
    restarted: 2,
  });
});

test('it ends a live read when the server stops', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const live = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=now&live=sse');

  const events = readEventStream(live);

  await ctx.readEvent(events);

  ctx.stopServer();

  const end = await events.next();

  expect(end).toBeNull();
});

test('it ends a live read when the client goes', async () => {
  const ctx = await setupTest();

  const client = new AbortController();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const live = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=now&live=sse', {
    signal: client.signal,
  });

  const events = readEventStream(live);

  await ctx.readEvent(events);

  client.abort();

  const end = await events.next();

  expect(end).toBeNull();
});

test.each([
  ['the consumer path', '/rpc/feeds/harbour_vessel'],
  ['a catch-up read', '/rpc/feeds/harbour_vessel/v1?offset=-1'],
  ['a live read', '/rpc/feeds/harbour_vessel/v1?offset=-1&live=sse'],
])('it logs a store error of %s and answers a bare 500', async (_title, path) => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  ctx.breakStore();

  const answer = await ctx.get(path);

  expect({
    status: answer.status,
    text: await answer.text(),
    logged: ctx.logged.map((entry) => entry.message),
  }).toStrictEqual({
    status: 500,
    text: 'Internal Server Error',
    logged: ['the /rpc/feeds read failed'],
  });
});

test('it logs a store error that ends a live read, and closes the stream cleanly', async () => {
  const ctx = await setupTest();

  await ctx.seedVersion({ version: 'v1' });
  await ctx.makeCurrent('v1');

  const answer = await ctx.get('/rpc/feeds/harbour_vessel/v1?offset=-1&live=sse');

  const events = readEventStream(answer);

  const caughtUp = await ctx.readEvent(events);

  ctx.breakStore();

  const ended = await ctx.readEvent(events);

  expect(caughtUp).toContain('"upToDate":true');
  expect(ended).toBeNull();
  expect(ctx.logged.map((entry) => entry.message)).toStrictEqual(['the /rpc/feeds read failed']);
});
