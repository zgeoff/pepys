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

test('it gives the same review in either arrival order', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.pull_request_review.submitted',
        event: 'delivery-1',
        entity: 'github:pull_request_review:9001',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'submitted',
          review: {
            id: 9001,
            state: 'approved',
            html_url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
          },
          pull_request: { id: 77, updated_at: '2026-10-01T09:00:00Z' },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.pull_request_review.dismissed',
        event: 'delivery-2',
        entity: 'github:pull_request_review:9001',
        at: '2026-10-02T09:00:00Z',
        payload: {
          action: 'submitted',
          review: {
            id: 9001,
            state: 'dismissed',
            html_url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
          },
          pull_request: { id: 77, updated_at: '2026-10-02T09:00:00Z' },
          repository: { id: 902 },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test('#neighbourhood gives the reviews of a pull request', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.pull_request_review.submitted',
      event: 'delivery-1',
      entity: 'github:pull_request_review:9001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'submitted',
        review: {
          id: 9001,
          state: 'approved',
          html_url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
        },
        pull_request: { id: 77, updated_at: '2026-10-01T09:00:00Z' },
        repository: { id: 902 },
      },
    },
  ]);

  const near = await ctx.client.neighbourhood({ id: 'github:pull_request:77' });

  expect(near).toStrictEqual({
    entities: [
      {
        id: toTagged<EntityID>('github:pull_request_review:9001'),
        kind: 'github:pull_request_review',
        title: 'approved',
        url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
        actor: null,
        updated_at: '2026-10-01T09:00:00Z',
        depth: 1,
      },
    ],
    links: [
      {
        type: 'reviews',
        from: toTagged<EntityID>('github:pull_request_review:9001'),
        to: toTagged<EntityID>('github:pull_request:77'),
        direction: 'incoming',
        origin: 'github_pull_request_review',
        confidence: 1,
        depth: 1,
      },
    ],
    unresolved: [toTagged<EntityID>('github:pull_request:77')],
    skippedConsumers: [],
    isTruncated: false,
  });
});

test.each([
  ['github:pull_request_review:9001'],
  ['https://github.example/acme/harbour/pull/7#pullrequestreview-9001'],
])('#get_entity finds the review by %p', async (id) => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.pull_request_review.submitted',
      event: 'delivery-1',
      entity: 'github:pull_request_review:9001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'submitted',
        review: {
          id: 9001,
          state: 'approved',
          html_url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
        },
        pull_request: { id: 77, updated_at: '2026-10-01T09:00:00Z' },
        repository: { id: 902 },
      },
    },
  ]);

  const found = await ctx.client.get_entity({ id });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('github:pull_request_review:9001'),
      kind: 'github:pull_request_review',
      title: 'approved',
      url: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
      actor: null,
      updated_at: '2026-10-01T09:00:00Z',
    },
    consumer: 'github_pull_request_review',
    table: 'github_pull_request_review',
    row: expect.any(Object),
  });
});
