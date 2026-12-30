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

test('it gives the same review comment in either arrival order, also after its deletion', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.review_comment.edited',
        event: 'delivery-1',
        entity: 'github:review_comment:5001',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'edited',
          comment: {
            id: 5001,
            body: 'Looks shallow.',
            path: 'charts/tides.md',
            html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
            created_at: '2026-10-01T09:00:00Z',
            updated_at: '2026-10-01T09:00:00Z',
          },
          pull_request: { id: 77 },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.review_comment.edited',
        event: 'delivery-2',
        entity: 'github:review_comment:5001',
        at: '2026-10-02T09:00:00Z',
        payload: {
          action: 'edited',
          comment: {
            id: 5001,
            body: 'Looks very shallow.',
            path: 'charts/tides.md',
            html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
            created_at: '2026-10-01T09:00:00Z',
            updated_at: '2026-10-02T09:00:00Z',
          },
          pull_request: { id: 77 },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.review_comment.deleted',
        event: 'delivery-3',
        entity: 'github:review_comment:5001',
        at: '2026-10-03T09:00:00Z',
        payload: {
          action: 'edited',
          comment: {
            id: 5001,
            body: 'Looks very shallow.',
            path: 'charts/tides.md',
            html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
            created_at: '2026-10-01T09:00:00Z',
            updated_at: '2026-10-03T09:00:00Z',
          },
          pull_request: { id: 77 },
          repository: { id: 902 },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test.each([
  ['github:review_comment:5001'],
  ['https://github.example/acme/harbour/pull/7#discussion_r5001'],
])('#get_entity finds a review comment by %p', async (id) => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.review_comment.created',
      event: 'delivery-1',
      entity: 'github:review_comment:5001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'edited',
        comment: {
          id: 5001,
          body: 'Looks shallow.',
          path: 'charts/tides.md',
          html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
          created_at: '2026-10-01T09:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        pull_request: { id: 77 },
        repository: { id: 902 },
      },
    },
  ]);

  const found = await ctx.client.get_entity({ id });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('github:review_comment:5001'),
      kind: 'github:review_comment',
      title: 'Looks shallow.',
      url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
      actor: null,
      updated_at: '2026-10-01T09:00:00Z',
    },
    consumer: 'github_review_comment',
    table: 'github_review_comment',
    row: expect.any(Object),
  });
});

test('#get_entity answers NOT_FOUND for a review comment that GitHub deleted', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.review_comment.created',
      event: 'delivery-1',
      entity: 'github:review_comment:5001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'edited',
        comment: {
          id: 5001,
          body: 'Looks shallow.',
          path: 'charts/tides.md',
          html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
          created_at: '2026-10-01T09:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        pull_request: { id: 77 },
        repository: { id: 902 },
      },
    },
    {
      type: 'github.review_comment.deleted',
      event: 'delivery-2',
      entity: 'github:review_comment:5001',
      at: '2026-10-02T09:00:00Z',
      payload: {
        action: 'edited',
        comment: {
          id: 5001,
          body: 'Looks shallow.',
          path: 'charts/tides.md',
          html_url: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
          created_at: '2026-10-01T09:00:00Z',
          updated_at: '2026-10-02T09:00:00Z',
        },
        pull_request: { id: 77 },
        repository: { id: 902 },
      },
    },
  ]);

  await expect(ctx.client.get_entity({ id: 'github:review_comment:5001' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
