import { expect, jest, onTestFinished, test } from 'bun:test';
import {
  CLIENT_CAPABILITIES_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from '@modelcontextprotocol/server';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import {
  checkDeployment,
  defineDeployment,
  definePlugin,
  defineQuery,
  defineTool,
} from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { createTestStore } from '@pepys/testing';
import { toTagged } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { DeploymentClient } from '../client/deployment-client.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import { harbourPlugin, harbourSource } from '../test-utils/harbour/harbour-plugin.ts';
import { readMCPAnswer } from '../test-utils/read-mcp-answer.ts';
import { startAuthorizedMCP } from '../test-utils/start-authorized-mcp.ts';
import { createApp } from './create-app.ts';
import { createRouter } from './create-router.ts';

async function setupTest(kinds: typeof harbourPlugin.entityKinds = harbourPlugin.entityKinds) {
  const names = z.array(z.string()).max(20).describe('Vessel names such as Tern.');

  const lookup = defineTool({
    name: 'pepys_harbour_list',
    description: 'Returns vessel names. Use for a list. Supply up to 20 names.',
    narrow: 'Choose fewer vessels.',
    reads: [],
    input: z.object({ names }),
    output: z.object({}),
    handler: () => Promise.resolve({}),
  });

  const plugin = { ...harbourPlugin, tools: [lookup] };

  const deployment = defineDeployment({
    name: 'harbour',
    plugins: [plugin],
    mcp: {
      tools: [
        'pepys_search',
        'pepys_get',
        'pepys_connections',
        'pepys_related',
        'pepys_path',
        lookup.name,
      ],
      kinds,
      fields: {},
    },
  });

  const store = await createTestStore({ plugins: [harbourPlugin] });

  onTestFinished(() => store[Symbol.asyncDispose]());

  const checked = checkDeployment(deployment);

  invariant(checked.ok, 'the harbour deployment is valid');

  const logged: { message: string; error: unknown }[] = [];
  const context = buildQueryContext(store.reader, checked.value);

  const logError = (message: string, error: unknown) => {
    logged.push({ message, error });
  };

  const app = createApp(context, { logError, oauth: null });

  // the HTTP status of each /rpc answer, which the client's error does not carry
  const statuses: number[] = [];

  const link = new RPCLink({
    url: '/rpc',
    origin: 'http://pepys.test',

    fetch: async (url, init) => {
      const response = await app.handle(new Request(url, init));

      statuses.push(response.status);

      return response;
    },
  });

  const client: DeploymentClient<typeof deployment> = createORPCClient(link);

  return {
    store,
    client,
    statuses,
    logged,
    answerRequest: (request: Request) => app.handle(request),

    startMCP: () => startAuthorizedMCP(context, logError),

    // each call starts the API with its OAuth routes and signs a client in
    callMCP: async (
      method: string,
      params: Readonly<Record<string, unknown>>,
      headers: Readonly<Record<string, string>> = {},
    ) => {
      const mcp = await startAuthorizedMCP(context, logError);

      return readMCPAnswer(mcp.sendRequest, method, params, headers);
    },
  };
}

test('it searches by alias and follows a link in either direction', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.vessel.named',
      event: 'evt-4',
      entity: 'harbour:vessel:7',
      at: '2026-10-08T07:00:00Z',
      payload: { name: 'Plover' },
    },
    {
      type: 'harbour.voyage.departed',
      event: 'evt-6',
      entity: 'harbour:voyage:14',
      at: '2026-10-08T08:00:00Z',
      payload: { vessel: 'harbour:vessel:7', port: 'harbour:port:north', confidence: 0.8 },
    },
  ]);

  const search = await ctx.callMCP('tools/call', {
    name: 'pepys_search',
    arguments: { query: 'PLOV' },
  });

  const related = await ctx.callMCP('tools/call', {
    name: 'pepys_related',
    arguments: { entity: 'plover', relationship: 'voyage_of', direction: 'incoming' },
  });

  const path = await ctx.callMCP('tools/call', {
    name: 'pepys_path',
    arguments: { from: 'harbour:voyage:14', to: 'plover' },
  });

  expect(search).toMatchObject({
    result: { structuredContent: { items: [{ id: 'harbour:vessel:7' }], total: 1 } },
  });

  expect(related).toMatchObject({
    result: { structuredContent: { items: [{ id: 'harbour:voyage:14' }], total: 1 } },
  });

  expect(path).toMatchObject({
    result: { structuredContent: { steps: [{ relationship: 'voyage_of', confidence: 0.8 }] } },
  });
});

test('it serves get_entity at /rpc', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.vessel.named',
      event: 'evt-1',
      entity: 'harbour:vessel:7',
      at: '2026-11-01T08:00:00.000Z',
      payload: { name: 'Tern' },
    },
  ]);

  const found = await ctx.client.get_entity({ id: 'harbour:vessel:7' });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('harbour:vessel:7'),
      kind: 'harbour:vessel',
      title: 'Tern',
      url: null,
      actor: null,
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    consumer: 'harbour_vessel',
    table: 'harbour_vessel',
    row: { id: 'harbour:vessel:7', name: 'Tern', updated_at: '2026-11-01T08:00:00.000Z' },
  });
});

test('it serves get_entity at /rpc by an alias', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.vessel.named',
      event: 'evt-1',
      entity: 'harbour:vessel:7',
      at: '2026-11-01T08:00:00.000Z',
      payload: { name: 'Tern' },
    },
  ]);

  const found = await ctx.client.get_entity({ id: 'TERN' });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('harbour:vessel:7'),
      kind: 'harbour:vessel',
      title: 'Tern',
      url: null,
      actor: null,
      updated_at: '2026-11-01T08:00:00.000Z',
    },
    consumer: 'harbour_vessel',
    table: 'harbour_vessel',
    row: { id: 'harbour:vessel:7', name: 'Tern', updated_at: '2026-11-01T08:00:00.000Z' },
  });
});

test('it answers 400 for a get_entity with an empty ID', async () => {
  const ctx = await setupTest();

  await expect(ctx.client.get_entity({ id: '' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

  expect(ctx.statuses).toStrictEqual([400]);
});

test('it looks up a summary by an alias', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.vessel.named',
      event: 'evt-1',
      entity: 'harbour:vessel:7',
      at: '2026-11-01T08:00:00.000Z',
      payload: { name: 'Tern' },
    },
  ]);

  const answer = await ctx.callMCP('tools/call', {
    name: 'pepys_get',
    arguments: { entity: 'tern' },
  });

  const vessel = expect.objectContaining({ id: 'harbour:vessel:7' });

  expect(answer).toStrictEqual({
    jsonrpc: '2.0',
    id: 1,
    result: expect.objectContaining({
      structuredContent: vessel,
    }),
  });
});

test('it serves neighbourhood at /rpc with every default filled in', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.voyage.departed',
      event: 'evt-1',
      entity: 'harbour:voyage:12',
      at: '2026-11-02T06:00:00.000Z',
      payload: { vessel: 'harbour:vessel:7', port: 'harbour:port:north', confidence: 1 },
    },
  ]);

  const near = await ctx.client.neighbourhood({ id: 'harbour:voyage:12' });

  expect(near).toStrictEqual({
    entities: [expect.objectContaining({ id: 'harbour:voyage:12', depth: 0 })],
    links: [expect.objectContaining({ type: 'voyage_of', to: 'harbour:vessel:7', depth: 1 })],
    unresolved: [toTagged<EntityID>('harbour:vessel:7')],
    skippedConsumers: [],
    isTruncated: false,
  });
});

test('it serves a plug-in query at /rpc by its name', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.voyage.departed',
      event: 'evt-1',
      entity: 'harbour:voyage:12',
      at: '2026-11-02T06:00:00.000Z',
      payload: { vessel: 'harbour:vessel:7', port: 'harbour:port:north', confidence: 1 },
    },
  ]);

  const counted = await ctx.client.harbour_voyage_count({ vessel: 'harbour:vessel:7' });

  expect(counted).toStrictEqual({ count: 1 });
});

test('it answers 404 for an entity no row holds', async () => {
  const ctx = await setupTest();

  await expect(ctx.client.get_entity({ id: 'harbour:vessel:404' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });

  expect(ctx.statuses).toStrictEqual([404]);
});

test('it answers 400 for a neighbourhood whose depth limit fails the input schema', async () => {
  const ctx = await setupTest();

  await expect(
    ctx.client.neighbourhood({ id: 'harbour:voyage:12', depthLimit: 0 }),
  ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

  expect(ctx.statuses).toStrictEqual([400]);
});

test('it answers 503 for a plug-in query whose consumer has no current version', async () => {
  const ctx = await setupTest();

  ctx.store.reader.markDown('harbour_voyage');

  await expect(
    ctx.client.harbour_voyage_count({ vessel: 'harbour:vessel:7' }),
  ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });

  expect(ctx.statuses).toStrictEqual([503]);
});

test('it logs nothing for a call on an entity no row holds', async () => {
  const ctx = await setupTest();

  await ctx.client.get_entity({ id: 'harbour:vessel:404' }).catch(() => null);

  expect(ctx.logged).toStrictEqual([]);
});

test('it logs nothing for an MCP tool call whose arguments fail the input schema', async () => {
  const ctx = await setupTest();
  const answer = await ctx.callMCP('tools/call', { name: 'pepys_get', arguments: {} });

  expect({ answer, logged: ctx.logged }).toStrictEqual({
    answer: { jsonrpc: '2.0', id: 1, result: expect.objectContaining({ isError: true }) },
    logged: [],
  });
});

test('it logs nothing for a plug-in query whose consumer has no current version', async () => {
  const ctx = await setupTest();

  ctx.store.reader.markDown('harbour_voyage');

  await ctx.client.harbour_voyage_count({ vessel: 'harbour:vessel:7' }).catch(() => null);

  expect(ctx.logged).toStrictEqual([]);
});

test('it leaves hidden neighbours and actor IDs out of a visible voyage', async () => {
  const ctx = await setupTest(['harbour:voyage']);

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.voyage.departed',
      event: 'evt-80',
      entity: 'harbour:voyage:80',
      at: '2026-08-01T10:00:00Z',
      payload: { vessel: 'harbour:vessel:22', port: 'harbour:port:west', confidence: 1 },
    },
  ]);

  const args = { entity: 'harbour:voyage:80' };

  const groups = await ctx.callMCP('tools/call', { name: 'pepys_connections', arguments: args });
  const record = await ctx.callMCP('tools/call', { name: 'pepys_get', arguments: args });

  expect(groups).toMatchObject({ result: { structuredContent: { items: [], total: 0 } } });
  expect(record).toMatchObject({ result: { structuredContent: { id: args.entity } } });
  expect(JSON.stringify(record)).not.toContain('harbour:vessel:22');
});

test('it bounds validation errors before a tool handler runs', async () => {
  const ctx = await setupTest();

  const answer = await ctx.callMCP('tools/call', {
    name: 'pepys_harbour_list',
    arguments: { names: Array.from({ length: 300 }, () => 0) },
  });

  expect(answer).toMatchObject({ result: { isError: true } });
  expect(Buffer.byteLength(JSON.stringify(answer))).toBeLessThan(12_000);
});

test('it refuses an RPC query that the deployment did not publish', async () => {
  const ctx = await setupTest();
  const answer = await ctx.callMCP('tools/call', { name: 'harbour_vessel_ports', arguments: {} });

  expect(answer).toMatchObject({ error: expect.anything() });
});

test('it lists each MCP tool as a read-only query with an object output schema', async () => {
  const ctx = await setupTest();

  // the request format of the 2026-07-28 revision, which lists an array output as { result: [...] }
  const listed = await ctx.callMCP(
    'tools/list',
    { _meta: { [PROTOCOL_VERSION_META_KEY]: '2026-07-28', [CLIENT_CAPABILITIES_META_KEY]: {} } },
    { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/list' },
  );

  const names = [
    'pepys_search',
    'pepys_get',
    'pepys_connections',
    'pepys_related',
    'pepys_path',
    'pepys_harbour_list',
  ];

  const tools = names.map((name) =>
    expect.objectContaining({
      name,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: expect.objectContaining({ type: 'object' }),
    }),
  );

  expect(listed).toMatchObject({ jsonrpc: '2.0', id: 1, result: { tools } });
});

test('it sends a keepalive into a quiet MCP listen stream every 5 seconds', async () => {
  const ctx = await setupTest();
  const mcp = await ctx.startMCP();

  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const response = await mcp.sendRequest(
    new Request('http://pepys.test/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2026-07-28',
        'mcp-method': 'subscriptions/listen',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'subscriptions/listen',
        params: {
          notifications: { toolsListChanged: true },
          _meta: { [PROTOCOL_VERSION_META_KEY]: '2026-07-28', [CLIENT_CAPABILITIES_META_KEY]: {} },
        },
      }),
    }),
  );

  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();

  invariant(reader, 'the listen stream has a body');

  // the first event acknowledges the subscription
  await reader.read();

  jest.advanceTimersByTime(5000);

  const next = await reader.read();

  expect(next).toStrictEqual({ done: false, value: ': keepalive\n\n' });
});

test('it returns an empty page when no links touch the start', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(harbourSource, [
    {
      type: 'harbour.vessel.named',
      event: 'evt-1',
      entity: 'harbour:vessel:7',
      at: '2026-11-01T08:00:00.000Z',
      payload: { name: 'Tern' },
    },
  ]);

  const answer = await ctx.callMCP('tools/call', {
    name: 'pepys_connections',
    arguments: { entity: 'harbour:vessel:7' },
  });

  expect(answer).toStrictEqual({
    jsonrpc: '2.0',
    id: 1,
    result: expect.objectContaining({
      structuredContent: expect.objectContaining({ items: [], total: 0 }),
    }),
  });
});

test('it answers an MCP tool call that fails with an error result', async () => {
  const ctx = await setupTest();

  const answer = await ctx.callMCP('tools/call', {
    name: 'pepys_get',
    arguments: { entity: 'harbour:vessel:404' },
  });

  expect(answer).toStrictEqual({
    jsonrpc: '2.0',
    id: 1,
    result: expect.objectContaining({ isError: true }),
  });
});

test('it logs a plug-in query whose answer fails its own output schema', async () => {
  const query = defineTool({
    name: 'pepys_tide_height',
    narrow: 'Specify a station.',
    description: 'Gives the tide in whole metres.',
    input: z.object({}),
    output: z.object({ metres: z.number().int() }),
    reads: [],
    handler: () => Promise.resolve({ metres: 2.5 }),
  });

  const plugin = definePlugin({ name: 'tide', tools: [query] });

  const checked = checkDeployment(
    defineDeployment({
      name: 'tide',
      plugins: [plugin],
      mcp: { tools: [query.name], kinds: [], fields: {} },
    }),
  );

  invariant(checked.ok, 'the tide deployment is valid');

  const store = await createTestStore({ plugins: [plugin] });

  onTestFinished(() => store[Symbol.asyncDispose]());

  const logged: { message: string; error: unknown }[] = [];

  const mcp = await startAuthorizedMCP(
    buildQueryContext(store.reader, checked.value),
    (message, error) => {
      logged.push({ message, error });
    },
  );

  await readMCPAnswer(mcp.sendRequest, 'tools/call', {
    name: 'pepys_tide_height',
    arguments: {},
  });

  expect(logged).toStrictEqual([
    {
      message: 'the /mcp call of pepys_tide_height failed',
      error: expect.objectContaining({ message: 'Output validation failed' }),
    },
  ]);
});

test('#createRouter refuses a plug-in query with a zod transform', () => {
  const query = defineQuery({
    name: 'harbour_tide',
    description: 'Gives the tide.',
    input: z.object({ at: z.string().transform((text) => new Date(text)) }),
    output: z.object({ metres: z.number() }),
    reads: [],
    handler: () => Promise.resolve({ metres: 2 }),
  });

  const plugin = definePlugin({ name: 'tide', queries: [query] });

  expect(() => createRouter(plugin.queries)).toThrow(/harbour_tide has a zod transform/u);
});

test('it answers /mcp with 404 when the API serves no OAuth routes', async () => {
  const ctx = await setupTest();

  const answered = await ctx.answerRequest(
    new Request('http://pepys.test/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    }),
  );

  expect(answered.status).toBe(404);
});

test('it refuses to build an app for a deployment with feeds and no feed runtime', async () => {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const store = await createTestStore({ plugins: [harbourPlugin] });

  stack.defer(() => store[Symbol.asyncDispose]());

  const checked = checkDeployment(
    defineDeployment({ name: 'harbour', plugins: [harbourPlugin], feeds: ['harbour_vessel'] }),
  );

  invariant(checked.ok);

  expect(() =>
    createApp(buildQueryContext(store.reader, checked.value), { logError: () => {}, oauth: null }),
  ).toThrow(/feeds dependency/u);
});
