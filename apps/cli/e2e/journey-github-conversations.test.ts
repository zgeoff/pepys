import { expect, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { DeploymentClient } from '@pepys/api';
import { defineDeployment } from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';
import { toTagged } from '@zgeoff/std';
import invariant from 'tiny-invariant';

function setupTest() {
  const deployment = defineDeployment({ name: 'github', plugins: [githubPlugin] });
  const apiURL = process.env['PEPYS_E2E_API_URL'];

  invariant(
    apiURL !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const api: DeploymentClient<typeof deployment> = createORPCClient(
    new RPCLink({ url: '/rpc', origin: new URL(apiURL).origin }),
  );

  return { api };
}

// The compiled consumers write these links into a file each, and the API joins them.
test("it returns a pull request's review, comment and review thread from the host's files", async () => {
  const ctx = setupTest();

  const near = await ctx.api.neighbourhood({ id: 'github:pull_request:1874433022' });

  expect({
    links: near.links
      .toSorted((left, right) => left.type.localeCompare(right.type))
      .map((link) => [link.type, link.from]),
    entities: near.entities.map((entity) => entity.id).toSorted(),
    unresolved: near.unresolved,
  }).toStrictEqual({
    links: [
      ['comment_on', toTagged<EntityID>('github:issue_comment:4100013')],
      ['reviews', toTagged<EntityID>('github:pull_request_review:3100013')],
      ['thread_on', toTagged<EntityID>('github:review_thread:5100013')],
    ],
    entities: [
      toTagged<EntityID>('github:issue_comment:4100013'),
      toTagged<EntityID>('github:pull_request:1874433022'),
      toTagged<EntityID>('github:pull_request_review:3100013'),
      toTagged<EntityID>('github:review_thread:5100013'),
    ],
    unresolved: [],
  });
});

test('it returns the comment of a review thread one link further on', async () => {
  const ctx = setupTest();

  const near = await ctx.api.neighbourhood({ id: 'github:review_thread:5100013' });

  expect(near.entities.map((entity) => entity.id).toSorted()).toStrictEqual([
    toTagged<EntityID>('github:pull_request:1874433022'),
    toTagged<EntityID>('github:review_comment:5100013'),
    toTagged<EntityID>('github:review_thread:5100013'),
  ]);
});

test('it finds an issue by owner, repository and number, with its comment', async () => {
  const ctx = setupTest();

  const found = await ctx.api.get_entity({ id: 'acme/harbour#21' });
  const near = await ctx.api.neighbourhood({ id: found.entity.id });

  expect({
    links: near.links.map((link) => [link.type, link.from]),
    entities: near.entities.map((entity) => entity.id).toSorted(),
    unresolved: near.unresolved,
  }).toStrictEqual({
    links: [['comment_on', toTagged<EntityID>('github:issue_comment:4100021')]],
    entities: [
      toTagged<EntityID>('github:issue:2100021'),
      toTagged<EntityID>('github:issue_comment:4100021'),
    ],
    unresolved: [],
  });
});

// no repository event arrives in the lane, so the row comes from the pull request facts
test('it finds a repository that only its pull requests and issues name', async () => {
  const ctx = setupTest();

  const found = await ctx.api.get_entity({ id: 'acme/harbour' });

  expect(found.entity.id).toBe(toTagged<EntityID>('github:repo:902'));
});
