import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { toTagged } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createApp } from '../app/create-app.ts';
import type { DeploymentClient } from '../client/deployment-client.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { harbourPlugin, harbourVesselConsumer } from '../test-utils/harbour/harbour-plugin.ts';
import { seedHarbourFiles } from '../test-utils/harbour/seed-harbour-files.ts';
import { readMCPAnswer } from '../test-utils/read-mcp-answer.ts';
import { writeCurrentVersion } from '../test-utils/seed-consumer-version.ts';
import { startAuthorizedMCP } from '../test-utils/start-authorized-mcp.ts';

async function setupTest() {
  const deployment = defineDeployment({
    name: 'harbour',
    plugins: [harbourPlugin],
    mcp: {
      tools: ['pepys_search', 'pepys_get', 'pepys_connections', 'pepys_related', 'pepys_path'],
      kinds: harbourPlugin.entityKinds,
      fields: {},
    },
  });

  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-api-files-'));

  stack.defer(() => rm(storeDirectory, { recursive: true, force: true }));

  const store = createStoreReader({ storeDirectory });

  stack.defer(() => store.close());

  const checked = checkDeployment(deployment);

  invariant(checked.ok, 'the harbour deployment is valid');

  const logged: { message: string; error: unknown }[] = [];
  const context = buildQueryContext(store, checked.value);

  const logError = (message: string, error: unknown) => {
    logged.push({ message, error });
  };

  const app = createApp(context, { logError, oauth: null });

  const link = new RPCLink({
    url: '/rpc',
    origin: 'http://pepys.test',

    fetch: (url, init) => app.handle(new Request(url, init)),
  });

  const client: DeploymentClient<typeof deployment> = createORPCClient(link);

  return {
    storeDirectory,
    client,
    logged,

    // each call starts the API with its OAuth routes and signs a client in
    callMCP: async (method: string, params: Readonly<Record<string, unknown>>) => {
      const mcp = await startAuthorizedMCP(context, logError);

      return readMCPAnswer(mcp.sendRequest, method, params);
    },
  };
}

test('it logs a call at /rpc that fails on a current file that is not a database', async () => {
  const ctx = await setupTest();

  const directory = join(ctx.storeDirectory, harbourVesselConsumer.name, 'v1');

  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'consumer.db'), 'a page torn in half');
  await writeCurrentVersion(ctx.storeDirectory, harbourVesselConsumer, 'v1');

  await ctx.client.get_entity({ id: 'harbour:vessel:7' }).catch(() => null);

  expect(ctx.logged).toStrictEqual([
    {
      message: 'the /rpc call of get_entity failed',
      error: expect.objectContaining({
        message: expect.stringContaining('File is not a database'),
      }),
    },
  ]);
});

test('it logs a call at /mcp that fails on a current file that is not a database', async () => {
  const ctx = await setupTest();

  const directory = join(ctx.storeDirectory, harbourVesselConsumer.name, 'v1');

  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'consumer.db'), 'a page torn in half');
  await writeCurrentVersion(ctx.storeDirectory, harbourVesselConsumer, 'v1');

  const answer = await ctx.callMCP('tools/call', {
    name: 'pepys_get',
    arguments: { entity: 'harbour:vessel:7' },
  });

  expect({ answer, logged: ctx.logged }).toStrictEqual({
    answer: { jsonrpc: '2.0', id: 1, result: expect.objectContaining({ isError: true }) },
    logged: [
      {
        message: 'the /mcp call of pepys_get failed',
        error: expect.objectContaining({
          message: expect.stringContaining('File is not a database'),
        }),
      },
    ],
  });
});

test('it serves get_entity from the file of the consumer that owns the kind', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const found = await ctx.client.get_entity({ id: 'harbour:voyage:12' });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('harbour:voyage:12'),
      kind: 'harbour:voyage',
      title: 'harbour:port:north',
      url: null,
      actor: toTagged<EntityID>('harbour:vessel:7'),
      updated_at: '2026-11-02T06:00:00.000Z',
    },
    consumer: 'harbour_voyage',
    table: 'harbour_voyage',
    row: {
      id: 'harbour:voyage:12',
      vessel_id: 'harbour:vessel:7',
      port_id: 'harbour:port:north',
      is_hailed: true,
      departed_at: '2026-11-02T06:00:00.000Z',
    },
  });
});

test('it finds a vessel by a Unicode alias alone and returns its title', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const found = await ctx.callMCP('tools/call', {
    name: 'pepys_search',
    arguments: { query: 'ÎLE', kind: 'harbour:vessel' },
  });

  const content = {
    items: [{ id: 'harbour:vessel:7', kind: 'harbour:vessel', title: 'Tern', match: 'text' }],
    total: 1,
    live: true,
  };

  expect(found).toStrictEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      content: [{ type: 'text', text: JSON.stringify(content) }],
      structuredContent: content,
    },
  });
});

test('it searches across attached files and continues at the last returned match', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const first = await ctx.callMCP('tools/call', {
    name: 'pepys_search',
    arguments: { query: 'n', limit: 1 },
  });

  const content = z.object({ nextCursor: z.string() });
  const result = z.object({ structuredContent: content });
  const cursor = z.object({ result }).parse(first).result.structuredContent.nextCursor;

  const second = await ctx.callMCP('tools/call', {
    name: 'pepys_search',
    arguments: { query: 'n', limit: 1, cursor },
  });

  expect(first).toMatchObject({
    result: { structuredContent: { total: 2, items: [{ id: 'harbour:voyage:12' }] } },
  });

  expect(second).toMatchObject({
    result: { structuredContent: { total: 2, items: [{ id: 'harbour:vessel:7' }] } },
  });
});

test('it serves get_entity by an alias from the file of the consumer that holds the alias', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const found = await ctx.client.get_entity({ id: 'Tern' });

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

test('it walks a link in one file to an entity in another', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const near = await ctx.client.neighbourhood({ id: 'harbour:vessel:7' });

  expect(near).toStrictEqual({
    entities: [
      {
        id: toTagged<EntityID>('harbour:vessel:7'),
        kind: 'harbour:vessel',
        title: 'Tern',
        url: null,
        actor: null,
        updated_at: '2026-11-01T08:00:00.000Z',
        depth: 0,
      },
      {
        id: toTagged<EntityID>('harbour:voyage:12'),
        kind: 'harbour:voyage',
        title: 'harbour:port:north',
        url: null,
        actor: toTagged<EntityID>('harbour:vessel:7'),
        updated_at: '2026-11-02T06:00:00.000Z',
        depth: 1,
      },
    ],
    links: [
      {
        type: 'voyage_of',
        from: toTagged<EntityID>('harbour:voyage:12'),
        to: toTagged<EntityID>('harbour:vessel:7'),
        direction: 'incoming',
        origin: 'harbour_voyage',
        confidence: 1,
        depth: 1,
      },
    ],
    unresolved: [],
    skippedConsumers: [],
    isTruncated: false,
  });
});

test('it runs a plug-in query that joins the tables of two files and reads the entity view', async () => {
  const ctx = await setupTest();

  await seedHarbourFiles(ctx.storeDirectory);

  const ports = await ctx.client.harbour_vessel_ports({});

  expect(ports).toStrictEqual({
    ports: [{ name: 'Tern', port: 'harbour:port:north', title: 'harbour:port:north' }],
  });
});

test('it lists only granted tools with descriptions', async () => {
  const ctx = await setupTest();
  const listed = await ctx.callMCP('tools/list', {});

  expect(listed).toStrictEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      tools: ['pepys_search', 'pepys_get', 'pepys_connections', 'pepys_related', 'pepys_path'].map(
        (name) => expect.objectContaining({ name, description: expect.any(String) }),
      ),
    },
  });
});

// the script runs in a process of its own, because serveAPI ends the process that it refuses in
test('it refuses search by meaning when only JavaScript turns telemetry off', async () => {
  const ctx = await setupTest();

  const script = `
    import { serveAPI } from '${join(import.meta.dir, 'serve-api.ts')}';
    import { quayPlugin } from '${join(import.meta.dir, '../test-utils/quay/quay-plugin.ts')}';
    import { defineDeployment } from '@pepys/kit';

    process.env.ORT_DISABLE_TELEMETRY = '1';

    const mcp = { tools: [], kinds: [], fields: {} };

    await serveAPI({
      deployment: defineDeployment({ name: 'quay', plugins: [quayPlugin], mcp }),
      environment: process.env,
    });
  `;

  const child = Bun.spawn([process.execPath, '-e', script], {
    cwd: import.meta.dir,
    env: {
      PATH: process.env['PATH'],
      PEPYS_STORE_DIR: ctx.storeDirectory,
      PEPYS_SEARCH_MODEL_DIR: join(ctx.storeDirectory, 'model'),
    },
    stderr: 'pipe',
  });

  const [stderr, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);

  expect({ exitCode, stderr }).toStrictEqual({
    exitCode: 1,
    stderr: expect.stringContaining('ORT_DISABLE_TELEMETRY is not 1 in the environment'),
  });
});
