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

test('it gives the same repository in either arrival order of its two streams', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.repository.edited',
        event: 'delivery-1',
        entity: 'github:repo:902',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'edited',
          repository: {
            id: 902,
            full_name: 'acme/harbour',
            html_url: 'https://github.example/acme/harbour',
            private: false,
            archived: false,
            default_branch: 'main',
            updated_at: '2026-10-01T09:00:00Z',
          },
        },
      },
      {
        type: 'github.pull_request.opened',
        event: 'delivery-2',
        entity: 'github:pull_request:77',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'opened',
          pull_request: {
            id: 77,
            updated_at: '2026-10-01T09:00:00Z',
            base: {
              repo: {
                id: 902,
                full_name: 'acme/harbour',
                html_url: 'https://github.example/acme/harbour',
                private: false,
                archived: false,
                default_branch: 'main',
                updated_at: '2026-10-01T09:00:00Z',
                open_issues_count: 4,
              },
            },
          },
        },
      },
      {
        type: 'github.pull_request.edited',
        event: 'delivery-3',
        entity: 'github:pull_request:77',
        at: '2026-10-02T09:00:00Z',
        payload: {
          action: 'edited',
          pull_request: {
            id: 77,
            updated_at: '2026-10-02T09:00:00Z',
            base: {
              repo: {
                id: 902,
                full_name: 'acme/harbour',
                html_url: 'https://github.example/acme/harbour',
                private: false,
                archived: false,
                default_branch: 'trunk',
                updated_at: '2026-10-02T09:00:00Z',
              },
            },
          },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test('it keeps the old name of a renamed repository in either arrival order of its two streams', async () => {
  const report = await applyInBothOrders({
    plugins: [githubPlugin],
    source: githubSource,
    facts: [
      {
        type: 'github.pull_request.opened',
        event: 'delivery-1',
        entity: 'github:pull_request:77',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'opened',
          pull_request: {
            id: 77,
            updated_at: '2026-10-01T09:00:00Z',
            base: {
              repo: {
                id: 902,
                full_name: 'acme/beacon',
                html_url: 'https://github.example/acme/beacon',
                private: false,
                archived: false,
                updated_at: '2026-10-01T09:00:00Z',
              },
            },
          },
        },
      },
      {
        type: 'github.repository.renamed',
        event: 'delivery-2',
        entity: 'github:repo:902',
        at: '2026-10-02T09:00:00Z',
        payload: {
          action: 'renamed',
          repository: {
            id: 902,
            full_name: 'acme/lantern',
            html_url: 'https://github.example/acme/lantern',
            private: false,
            archived: false,
            updated_at: '2026-10-02T09:00:00Z',
          },
        },
      },
    ],
  });

  expect(report.isSame).toBeTrue();
});

test.each([['github:repo:902'], ['Acme/Harbour'], ['https://github.example/acme/harbour']])(
  '#get_entity finds a repository that only a pull request named, by %p',
  async (id) => {
    const ctx = await setupTest();

    await ctx.store.apply(githubSource, [
      {
        type: 'github.pull_request.opened',
        event: 'delivery-1',
        entity: 'github:pull_request:77',
        at: '2026-10-01T09:00:00Z',
        payload: {
          action: 'opened',
          pull_request: {
            id: 77,
            updated_at: '2026-10-01T09:00:00Z',
            base: {
              repo: {
                id: 902,
                full_name: 'acme/harbour',
                html_url: 'https://github.example/acme/harbour',
                private: false,
                archived: false,
                updated_at: '2026-10-01T07:00:00Z',
              },
            },
          },
        },
      },
    ]);

    const found = await ctx.client.get_entity({ id });

    expect(found).toStrictEqual({
      entity: {
        id: toTagged<EntityID>('github:repo:902'),
        kind: 'github:repo',
        title: 'acme/harbour',
        url: 'https://github.example/acme/harbour',
        actor: null,
        updated_at: '2026-10-01T07:00:00Z',
      },
      consumer: 'github_repository',
      table: 'github_repository',
      row: expect.any(Object),
    });
  },
);

test('#get_entity answers NOT_FOUND for a repository that GitHub deleted', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.repository.deleted',
      event: 'delivery-1',
      entity: 'github:repo:902',
      at: '2026-10-01T09:00:00Z',
      payload: {
        action: 'deleted',
        repository: {
          id: 902,
          full_name: 'acme/harbour',
          html_url: 'https://github.example/acme/harbour',
          private: false,
          archived: false,
          updated_at: '2026-10-01T09:00:00Z',
        },
      },
    },
  ]);

  await expect(ctx.client.get_entity({ id: 'github:repo:902' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
