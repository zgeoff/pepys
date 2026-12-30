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

test('it links the same comments in either arrival order of its two streams', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.issue_comment.created',
        event: 'delivery-1',
        entity: 'github:issue_comment:4002',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'created',
          comment: {
            id: 4002,
            body: 'Sounded it twice.',
            html_url: 'https://github.example/acme/harbour/pull/7#issuecomment-4002',
            created_at: '2026-10-01T09:00:00Z',
            updated_at: '2026-10-01T09:00:00Z',
          },
          issue: { id: 2107, number: 7, pull_request: {} },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.issue_comment.created',
        event: 'delivery-2',
        entity: 'github:issue_comment:4001',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'created',
          comment: {
            id: 4001,
            body: 'Sounded it twice.',
            html_url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
            created_at: '2026-10-01T09:00:00Z',
            updated_at: '2026-10-01T09:00:00Z',
          },
          issue: { id: 2107, number: 7, pull_request: {} },
          repository: { id: 902 },
        },
      },
      {
        type: 'github.pull_request.opened',
        event: 'delivery-3',
        entity: 'github:pull_request:77',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'opened',
          pull_request: {
            id: 77,
            number: 7,
            updated_at: '2026-10-01T09:00:00Z',
            base: { repo: { id: 902 } },
          },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test('#neighbourhood gives the conversation of a pull request that arrived after a comment', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue_comment.created',
      event: 'delivery-1',
      entity: 'github:issue_comment:4001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'created',
        comment: {
          id: 4001,
          body: 'Sounded it twice.',
          html_url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-01T09:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        issue: { id: 2107, number: 7, pull_request: {} },
        repository: { id: 902 },
      },
    },
  ]);

  await ctx.store.apply(githubSource, [
    {
      type: 'github.pull_request.opened',
      event: 'delivery-2',
      entity: 'github:pull_request:77',
      at: '2026-10-02T09:00:00Z',
      payload: {
        action: 'opened',
        pull_request: {
          id: 77,
          number: 7,
          updated_at: '2026-10-02T09:00:00Z',
          base: { repo: { id: 902 } },
        },
      },
    },
  ]);

  const near = await ctx.client.neighbourhood({ id: 'github:pull_request:77' });

  expect(near).toStrictEqual({
    entities: [
      {
        id: toTagged<EntityID>('github:issue_comment:4001'),
        kind: 'github:issue_comment',
        title: 'Sounded it twice.',
        url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
        actor: null,
        updated_at: '2026-10-01T09:00:00Z',
        depth: 1,
      },
    ],
    links: [
      {
        type: 'comment_on',
        from: toTagged<EntityID>('github:issue_comment:4001'),
        to: toTagged<EntityID>('github:pull_request:77'),
        direction: 'incoming',
        origin: 'github_issue_comment',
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
  ['github:issue_comment:4001'],
  ['https://github.example/acme/harbour/pull/7#issuecomment-4001'],
])('#get_entity finds a comment by %p', async (id) => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue_comment.created',
      event: 'delivery-1',
      entity: 'github:issue_comment:4001',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'created',
        comment: {
          id: 4001,
          body: 'Sounded it twice.',
          html_url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-01T09:00:00Z',
          updated_at: '2026-10-01T09:00:00Z',
        },
        issue: { id: 2107, number: 7, pull_request: {} },
        repository: { id: 902 },
      },
    },
  ]);

  const found = await ctx.client.get_entity({ id });

  expect(found).toStrictEqual({
    entity: {
      id: toTagged<EntityID>('github:issue_comment:4001'),
      kind: 'github:issue_comment',
      title: 'Sounded it twice.',
      url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
      actor: null,
      updated_at: '2026-10-01T09:00:00Z',
    },
    consumer: 'github_issue_comment',
    table: 'github_issue_comment',
    row: expect.any(Object),
  });
});

test('#get_entity answers NOT_FOUND for a comment that GitHub deleted', async () => {
  const ctx = await setupTest();

  const payload = {
    action: 'created',
    comment: {
      id: 4001,
      body: 'Sounded it twice.',
      html_url: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
      created_at: '2026-10-01T09:00:00Z',
      updated_at: '2026-10-01T09:00:00Z',
    },
    issue: { id: 2107, number: 7, pull_request: {} },
    repository: { id: 902 },
  };

  await ctx.store.apply(githubSource, [
    {
      type: 'github.issue_comment.created',
      event: 'delivery-1',
      entity: 'github:issue_comment:4001',
      at: '2026-10-01T09:00:00Z',
      payload,
    },
    {
      type: 'github.issue_comment.deleted',
      event: 'delivery-2',
      entity: 'github:issue_comment:4001',
      at: '2026-10-02T09:00:00Z',
      payload,
    },
  ]);

  await expect(ctx.client.get_entity({ id: 'github:issue_comment:4001' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
