import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { DeploymentClient } from '@pepys/api';
import { stopProcessGroup } from '@pepys/stack/stop-process-group';
import { mintServiceSecret } from '@zgeoff/mcp-auth';
import { waitFor } from '@zgeoff/testing';
import { claimFreePorts } from '@zgeoff/testing/process';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { buildGithubDelivery } from './fixtures/build-github-delivery.ts';
import type { e2eDeployment } from './fixtures/e2e-deployment.ts';
import { writeGithubDelivery } from './fixtures/write-github-delivery.ts';

// Sends an invented pull request of its own, then searches it in words that neither its title nor
// its description holds, on the real model. It reads the model that `bun run search-model:e2e`
// downloads. The journey that counts the preload's pull requests runs before this file.
async function setupTest() {
  const storeDirectory = process.env['PEPYS_STORE_DIR'];
  const ingestURL = process.env['PEPYS_E2E_INGEST_URL'];
  const rpcURL = process.env['PEPYS_E2E_API_URL'];

  invariant(
    storeDirectory !== undefined && ingestURL !== undefined && rpcURL !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const delivery = buildGithubDelivery({
    deliveryID: 'github-search-delivery-1',
    action: 'opened',
    title: 'Oil the winch drum',
    updatedAt: '2026-10-05T09:00:00Z',
    number: 77,
    botBody: 'The cable squeaks whenever the crew hauls a load.',
  });

  await writeGithubDelivery(`${ingestURL}/webhook/github`, delivery);

  const api = createORPCClient<DeploymentClient<typeof e2eDeployment>>(
    new RPCLink({ url: '/rpc', origin: new URL(rpcURL).origin }),
  );

  // the host applies the delivery first, so the first pass of the search API reads it
  await waitFor(() => api.get_entity({ id: 'acme/harbour#77' }));

  const directory = await mkdtemp(join(tmpdir(), 'pepys-e2e-search-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const ports = claimFreePorts(1);
  const origin = `http://127.0.0.1:${ports.take()}`;
  const secret = mintServiceSecret();
  const serviceTokensFile = join(directory, 'service-tokens.json');
  const clients = { 'search-test': { scopes: ['read'], secretDigests: [secret.digest] } };

  await writeFile(serviceTokensFile, JSON.stringify({ resource: `${origin}/mcp`, clients }), {
    mode: 0o600,
  });

  const searchAPI = Bun.spawn(
    [process.execPath, join(import.meta.dir, 'fixtures/serve-search-api.ts')],
    {
      env: {
        ...process.env,
        PEPYS_API_PORT: new URL(origin).port,
        PEPYS_API_PUBLIC_URL: origin,
        PEPYS_AUTH_DIR: join(directory, 'auth'),
        PEPYS_API_SERVICE_TOKENS_FILE: serviceTokensFile,
        PEPYS_SEARCH_MODEL_DIR: join(import.meta.dir, '../../../build/search-model'),
        ORT_DISABLE_TELEMETRY: '1',
      },
      stdout: 'inherit',
      stderr: 'inherit',
      detached: true,
    },
  );

  onTestFinished(() => stopProcessGroup(searchAPI));

  const token = await waitFor(async () => {
    const response = await fetch(`${origin}/oauth2/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`service:search-test:${secret.secret}`)}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials&scope=read',
    });

    const body: unknown = await response.json();

    return z.object({ access_token: z.string() }).parse(body).access_token;
  });

  return {
    readFound: async (query: string) => {
      const response = await fetch(`${origin}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'pepys_search', arguments: { query, kind: 'github:pull_request' } },
        }),
      });

      const text = await response.text();

      const data = text.split('\n').find((line) => line.startsWith('data: '));
      const item = z.object({ title: z.string(), match: z.string() });
      const result = z.object({ structuredContent: z.object({ items: z.array(item) }) });

      return z.object({ result }).parse(JSON.parse(data?.slice(6) ?? text)).result.structuredContent
        .items;
    },
  };
}

test('it finds a pull request that a search describes in other words', async () => {
  const ctx = await setupTest();

  // the index fills after the API starts
  await waitFor(async () => {
    const found = await ctx.readFound('lubricating hoisting machinery');

    expect(found[0]).toStrictEqual({ title: 'Oil the winch drum', match: 'similar' });
  });
});

test('it lists an exact match first', async () => {
  const ctx = await setupTest();

  await waitFor(async () => {
    const found = await ctx.readFound('acme/harbour#77');

    expect(found[0]).toStrictEqual({ title: 'Oil the winch drum', match: 'text' });
  });
});
