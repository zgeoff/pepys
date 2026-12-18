import { expect, onTestFinished, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { buildQueryContext, createApp } from '@pepys/api';
import type { DeploymentClient } from '@pepys/api';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import { createTestStore } from '@pepys/testing';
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
  const rowID = 'github:workflow_status:771:push:.github/workflows/main.yml';
  const repository = { id: 771, full_name: 'wren/kite', default_branch: 'main' };

  const buildRunPayload = (conclusion: string) => ({
    action: 'completed',
    workflow_run: {
      id: 9005,
      run_number: 5,
      run_attempt: 1,
      event: 'push',
      head_branch: 'main',
      head_sha: 'a4c8d84',
      conclusion,
      path: '.github/workflows/main.yml',
      html_url: 'https://github.example/wren/kite/actions/runs/9005',
      run_started_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:05:00Z',
    },
    repository,
  });

  return { store, client, rowID, buildRunPayload };
}

test('#get_entity finds the row of a workflow by its entity ID', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.workflow_run.completed',
      event: 'workflow-run-1',
      entity: 'github:workflow_run:9005',
      at: '2026-12-01T10:05:00Z',
      payload: ctx.buildRunPayload('failure'),
    },
  ]);

  const entity = await ctx.client.get_entity({ id: ctx.rowID });

  expect(entity).toMatchObject({
    consumer: 'github_workflow_status',
    entity: {
      id: ctx.rowID,
      kind: 'github:workflow_status',
      title: '.github/workflows/main.yml',
      url: 'https://github.example/wren/kite/actions/runs/9005',
      updated_at: '2026-12-01T10:05:00Z',
    },
    row: { state: 'failing', run_number: 5, failing_since: '2026-12-01T10:05:00Z' },
  });
});

test('#get_entity answers NOT_FOUND for a run that changes nothing', async () => {
  const ctx = await setupTest();

  await ctx.store.apply(githubSource, [
    {
      type: 'github.workflow_run.completed',
      event: 'workflow-run-1',
      entity: 'github:workflow_run:9005',
      at: '2026-12-01T10:05:00Z',
      payload: ctx.buildRunPayload('cancelled'),
    },
  ]);

  const error = await ctx.client.get_entity({ id: ctx.rowID }).then(
    () => null,
    (error_: unknown) => error_,
  );

  expect(error).toMatchObject({ code: 'NOT_FOUND' });
});
