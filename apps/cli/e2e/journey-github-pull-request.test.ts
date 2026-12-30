import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createStoreReader, readChangeOperations, readOffsets } from '@pepys/api';
import type { DeploymentClient } from '@pepys/api';
import { defineDeployment } from '@pepys/kit';
import type { EntityID, StreamName } from '@pepys/kit';
import { githubPlugin, githubPullRequestConsumer } from '@pepys/source-github';
import { stopProcessGroup } from '@pepys/stack/stop-process-group';
import { S2 } from '@s2-dev/streamstore';
import { toTagged } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { buildRepositoryFields } from './fixtures/build-repository-fields.ts';

function setupTest() {
  const deployment = defineDeployment({ name: 'github', plugins: [githubPlugin] });
  const s2Endpoint = process.env['PEPYS_S2_ENDPOINT'];
  const s2AccessToken = process.env['PEPYS_S2_ACCESS_TOKEN'];
  const s2Basin = process.env['PEPYS_S2_BASIN'];
  const storeDirectory = process.env['PEPYS_STORE_DIR'];
  const apiURL = process.env['PEPYS_E2E_API_URL'];

  invariant(
    s2Endpoint !== undefined &&
      s2AccessToken !== undefined &&
      s2Basin !== undefined &&
      storeDirectory !== undefined &&
      apiURL !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const host = join(import.meta.dir, '../../../target/debug/pepys');
  const store = createStoreReader({ storeDirectory });

  onTestFinished(() => store.close());

  const s2 = new S2({
    accessToken: s2AccessToken,
    endpoints: { account: s2Endpoint, basin: s2Endpoint },
  });

  const apiAddress = new URL(apiURL);

  const api: DeploymentClient<typeof deployment> = createORPCClient(
    new RPCLink({ url: '/rpc', origin: apiAddress.origin }),
  );

  return {
    api,
    runHost: async (args: readonly string[]) => {
      // the preload sets the host's variables after start-up, which a spawn without env misses
      const child = Bun.spawn([host, ...args], {
        env: process.env,
        stdout: 'pipe',
        stderr: 'inherit',
        detached: true,
      });

      onTestFinished(() => stopProcessGroup(child));

      const [stdout, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
      ]);

      return { exitCode, stdout };
    },
    readTail: () => s2.basin(s2Basin).stream('facts.github.pull_request').checkTail(),
    readPullRequests: () =>
      store.withConsumers([githubPullRequestConsumer], (db) =>
        db.selectFrom('github_pull_request').selectAll().orderBy('id').execute(),
      ),
    readReleaseBumps: () =>
      store.withConsumers([githubPullRequestConsumer], (db) =>
        db.selectFrom('github_release_bump').selectAll().orderBy('release_tag').execute(),
      ),
    readOffsets: () => readOffsets(store, githubPullRequestConsumer),
    readChangeOperations: () => readChangeOperations(store, githubPullRequestConsumer),
  };
}

test('it appends five records after six deliveries, because ingest drops the repeat of a stored body', async () => {
  const ctx = setupTest();

  const response = await ctx.readTail();

  expect(response.tail.seqNum).toBe(5);
});

test('it stores the row of the newest update of each pull request, not the older one of pull request 12 that arrived out of order', async () => {
  const ctx = setupTest();

  const result: unknown = await ctx.readPullRequests();

  expect(result).toStrictEqual({
    ok: true,
    value: [
      {
        id: 'github:pull_request:1874433021',
        number: 12,
        repository_id: 'github:repo:902',
        title: 'Add the harbour map and tides',
        state: 'open',
        is_draft: 0,
        is_merged: 0,
        author_id: 'github:user:4401',
        url: 'https://github.example/Acme/Harbour/pull/12',
        merge_commit_sha: null,
        created_at: '2026-10-01T08:00:00Z',
        updated_at: '2026-10-01T10:00:00Z',
        closed_at: null,
        merged_at: null,
        payload: expect.any(String),
      },
      {
        id: 'github:pull_request:1874433022',
        number: 13,
        repository_id: 'github:repo:902',
        title: 'Bump the harbour kit',
        state: 'open',
        is_draft: 0,
        is_merged: 0,
        author_id: 'github:user:4401',
        url: 'https://github.example/Acme/Harbour/pull/13',
        merge_commit_sha: null,
        created_at: '2026-10-01T08:00:00Z',
        updated_at: '2026-10-03T10:00:00Z',
        closed_at: null,
        merged_at: null,
        payload: expect.any(String),
      },
    ],
  });
});

test("it records the stream's last sequence number as the consumer's offset", async () => {
  const ctx = setupTest();

  const result = await ctx.readOffsets();

  expect(result).toStrictEqual({
    ok: true,
    value: [{ stream: toTagged<StreamName>('facts.github.pull_request'), lastSeqNum: 4 }],
  });
});

test('it writes the row, alias, repository link and bump inserts, then their updates from the newer fact, to the change log', async () => {
  const ctx = setupTest();

  const result = await ctx.readChangeOperations();

  expect(result).toStrictEqual({
    ok: true,
    value: [
      { key: '["github:pull_request:1874433021"]', operation: 'insert' },
      { key: '["https://github.example/acme/harbour/pull/12"]', operation: 'insert' },
      { key: '["acme/harbour#12"]', operation: 'insert' },
      {
        key: '["in_repository","github:pull_request:1874433021","github:repo:902"]',
        operation: 'insert',
      },
      { key: '["github:pull_request:1874433021"]', operation: 'update' },
      { key: '["https://github.example/acme/harbour/pull/12"]', operation: 'update' },
      { key: '["acme/harbour#12"]', operation: 'update' },
      {
        key: '["in_repository","github:pull_request:1874433021","github:repo:902"]',
        operation: 'update',
      },
      { key: '["github:pull_request:1874433022"]', operation: 'insert' },
      { key: '["https://github.example/acme/harbour/pull/13"]', operation: 'insert' },
      { key: '["acme/harbour#13"]', operation: 'insert' },
      {
        key: '["in_repository","github:pull_request:1874433022","github:repo:902"]',
        operation: 'insert',
      },
      { key: '["github:pull_request:1874433022","acme/kit","v2.0.0"]', operation: 'insert' },
      { key: '["github:pull_request:1874433022"]', operation: 'update' },
      { key: '["https://github.example/acme/harbour/pull/13"]', operation: 'update' },
      { key: '["acme/harbour#13"]', operation: 'update' },
      {
        key: '["in_repository","github:pull_request:1874433022","github:repo:902"]',
        operation: 'update',
      },
      { key: '["github:pull_request:1874433022","acme/kit","v2.0.0"]', operation: 'delete' },
      { key: '["github:pull_request:1874433022","acme/kit","v1.9.0"]', operation: 'insert' },
    ],
  });
});

// The second delivery of pull request 13 names another release than the first. The consumer finds
// the first release only in the payload the host stored, so a bump row of v2.0.0 left behind shows
// the consumer ignored it.
test('it keeps only the release bump of the newest body, which the consumer finds in the stored payload', async () => {
  const ctx = setupTest();

  const result = await ctx.readReleaseBumps();

  expect(result).toStrictEqual({
    ok: true,
    value: [
      {
        pull_request_id: toTagged<EntityID>('github:pull_request:1874433022'),
        release_repository: 'acme/kit',
        release_tag: 'v1.9.0',
      },
    ],
  });
});

test('it shows an empty preview diff for the module that is already current', async () => {
  const ctx = setupTest();

  const output = await ctx.runHost(['preview', 'github_pull_request']);

  const diff: unknown = JSON.parse(output.stdout);

  expect({ exitCode: output.exitCode, diff }).toStrictEqual({
    exitCode: 0,
    diff: {},
  });
});

test('it swaps nothing when up runs again with the same consumers.json', async () => {
  const ctx = setupTest();

  // one consumer, because the debug host compiles each module for seconds on a CI runner
  const output = await ctx.runHost(['up', 'github_pull_request']);

  expect(output).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringMatching(/^github_pull_request [0-9a-f]{64}: no swap/u),
  });
});

// The delivery's html_url has capitals, so a hit on these lowercase aliases shows the compiled
// module lowercases what it stores.
test.each([['acme/harbour#12'], ['https://github.example/acme/harbour/pull/12']])(
  "it serves the stored row through the API's get_entity by the lowercase alias %p",
  async (alias) => {
    const ctx = setupTest();

    const result = await ctx.api.get_entity({ id: alias });

    expect(result).toStrictEqual({
      entity: {
        id: toTagged<EntityID>('github:pull_request:1874433021'),
        kind: 'github:pull_request',
        title: 'Add the harbour map and tides',
        url: 'https://github.example/Acme/Harbour/pull/12',
        actor: toTagged<EntityID>('github:user:4401'),
        updated_at: '2026-10-01T10:00:00Z',
      },
      consumer: 'github_pull_request',
      table: 'github_pull_request',
      row: expect.objectContaining({ id: 'github:pull_request:1874433021', number: 12 }),
    });
  },
);

test("it serves the stored row through the API's get_entity", async () => {
  const ctx = setupTest();

  const result = await ctx.api.get_entity({ id: 'github:pull_request:1874433021' });

  expect(result).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('github:pull_request:1874433021'),
      kind: 'github:pull_request',
      title: 'Add the harbour map and tides',
      url: 'https://github.example/Acme/Harbour/pull/12',
      actor: toTagged<EntityID>('github:user:4401'),
      updated_at: '2026-10-01T10:00:00Z',
    },
    consumer: 'github_pull_request',
    table: 'github_pull_request',
    row: {
      id: 'github:pull_request:1874433021',
      number: 12,
      repository_id: 'github:repo:902',
      title: 'Add the harbour map and tides',
      state: 'open',
      is_draft: false,
      is_merged: false,
      author_id: 'github:user:4401',
      url: 'https://github.example/Acme/Harbour/pull/12',
      merge_commit_sha: null,
      created_at: '2026-10-01T08:00:00Z',
      updated_at: '2026-10-01T10:00:00Z',
      closed_at: null,
      merged_at: null,
      payload: {
        id: 1_874_433_021,
        number: 12,
        title: 'Add the harbour map and tides',
        state: 'open',
        draft: false,
        merged: false,
        merge_commit_sha: null,
        html_url: 'https://github.example/Acme/Harbour/pull/12',
        user: { id: 4401 },
        base: { repo: buildRepositoryFields() },
        created_at: '2026-10-01T08:00:00Z',
        updated_at: '2026-10-01T10:00:00Z',
        closed_at: null,
        merged_at: null,
      },
    },
  });
});
