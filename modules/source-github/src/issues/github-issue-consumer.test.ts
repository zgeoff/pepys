import { expect, onTestFinished, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { buildQueryContext, createApp } from '@pepys/api';
import type { DeploymentClient } from '@pepys/api';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { applyInBothOrders, createTestStore } from '@pepys/testing';
import { toTagged } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { githubPlugin } from '../github-plugin.ts';
import { githubSource } from '../github-source.ts';

async function setupTest() {
  const deployment = defineDeployment({ name: 'harbour', plugins: [githubPlugin] });
  const checked = checkDeployment(deployment);

  invariant(checked.ok, 'the GitHub deployment passes the check');

  const store = await createTestStore({ plugins: [githubPlugin] });

  onTestFinished(() => store[Symbol.asyncDispose]());

  const app = createApp(buildQueryContext(store.reader, checked.value), {
    logError: () => {},
    oauth: null,
  });

  const link = new RPCLink({
    url: '/rpc',
    origin: 'http://pepys.test',

    fetch: (url, init) => app.handle(new Request(url, init)),
  });

  const client: DeploymentClient<typeof deployment> = createORPCClient(link);

  return { store, client };
}

test('it gives the same issue in either arrival order', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.issue.edited',
        event: 'delivery-1',
        entity: 'github:issue:2107',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'edited',
          issue: {
            id: 2107,
            number: 7,
            title: 'Reset the buoy',
            state: 'open',
            html_url: 'https://github.example/acme/harbour/issues/7',
            created_at: '2026-10-01T08:00:00Z',
            updated_at: '2026-10-01T09:00:00Z',
          },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.issue.edited',
        event: 'delivery-2',
        entity: 'github:issue:2107',
        at: '2026-10-02T09:00:00Z',
        payload: {
          action: 'edited',
          issue: {
            id: 2107,
            number: 7,
            title: 'Reset the north buoy',
            state: 'open',
            html_url: 'https://github.example/acme/harbour/issues/7',
            created_at: '2026-10-01T08:00:00Z',
            updated_at: '2026-10-02T09:00:00Z',
          },
          repository: { id: 902 },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test.each([
  ['github:issue:2107'],
  ['Acme/Harbour#7'],
  ['https://github.example/acme/harbour/issues/7'],
])('#get_entity finds the issue by %p', async (id) => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue.opened',
      event: 'delivery-1',
      entity: 'github:issue:2107',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'edited',
        issue: {
          id: 2107,
          number: 7,
          title: 'Reset the north buoy',
          state: 'open',
          html_url: 'https://github.example/acme/harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        repository: { id: 902 },
      },
    },
  ]);

  const found = await ctx.client.get_entity({ id });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('github:issue:2107'),
      kind: 'github:issue',
      title: 'Reset the north buoy',
      url: 'https://github.example/acme/harbour/issues/7',
      actor: null,
      updated_at: '2026-10-01T09:00:00Z',
    },
    consumer: 'github_issue',
    table: 'github_issue',
    row: expect.any(Object),
  });
});

test('#get_entity answers NOT_FOUND for an issue that GitHub deleted', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue.opened',
      event: 'delivery-1',
      entity: 'github:issue:2107',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'edited',
        issue: {
          id: 2107,
          number: 7,
          title: 'Reset the north buoy',
          state: 'open',
          html_url: 'https://github.example/acme/harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        repository: { id: 902 },
      },
    },
    {
      type: 'github.issue.deleted',
      event: 'delivery-2',
      entity: 'github:issue:2107',
      at: '2026-10-02T09:00:00Z',
      payload: {
        action: 'edited',
        issue: {
          id: 2107,
          number: 7,
          title: 'Reset the north buoy',
          state: 'open',
          html_url: 'https://github.example/acme/harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-02T09:00:00Z',
        },
        repository: { id: 902 },
      },
    },
  ]);

  await expect(ctx.client.get_entity({ id: 'github:issue:2107' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test.each([
  { walk: 'leaves the repository out of', includeHubs: false, links: [] },
  {
    walk: 'reaches the repository in',
    includeHubs: true,
    links: [
      {
        type: 'in_repository',
        from: toTagged<EntityID>('github:issue:2107'),
        to: toTagged<EntityID>('github:repo:902'),
        direction: 'outgoing',
        origin: 'github_issue',
        confidence: 1,
        depth: 1,
      },
    ],
  },
])('#neighbourhood $walk a walk from an issue when includeHubs is $includeHubs', async (row) => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue.opened',
      event: 'delivery-1',
      entity: 'github:issue:2107',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'edited',
        issue: {
          id: 2107,
          number: 7,
          title: 'Reset the north buoy',
          state: 'open',
          html_url: 'https://github.example/acme/harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        repository: { id: 902 },
      },
    },
  ]);

  const near = await ctx.client.neighbourhood({
    id: 'github:issue:2107',
    includeHubs: row.includeHubs,
  });

  expect(near).toStrictEqual({
    entities: [
      {
        id: toTagged<EntityID>('github:issue:2107'),
        kind: 'github:issue',
        title: 'Reset the north buoy',
        url: 'https://github.example/acme/harbour/issues/7',
        actor: null,
        updated_at: '2026-10-01T09:00:00Z',
        depth: 0,
      },
    ],
    links: [...row.links],
    unresolved: row.links.map((link) => link.to),
    skippedConsumers: [],
    isTruncated: false,
  });
});
