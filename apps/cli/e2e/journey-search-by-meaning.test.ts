import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stopProcessGroup } from '@pepys/stack/stop-process-group';
import { mintServiceSecret } from '@zgeoff/mcp-auth';
import { waitFor } from '@zgeoff/testing';
import { claimFreePorts } from '@zgeoff/testing/process';
import invariant from 'tiny-invariant';
import { z } from 'zod';

// Searches the invented pull requests that the preload sends, in words that their titles and
// descriptions don't hold, on the real model. It reads the model that `bun run search-model:e2e`
// downloads. It sends nothing, so the tests that count the preload's facts hold in any order.
async function setupTest() {
  const storeDirectory = process.env['PEPYS_STORE_DIR'];

  invariant(
    storeDirectory !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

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

// two queries with different answers, so no fixed order of the two pull requests passes both
test.each([
  ['upgrade a dependency to its newest version', 'Bump the harbour kit'],
  ['chart of sea levels', 'Add the harbour map and tides'],
])('it finds the pull request that %p describes in other words', async (query, title) => {
  const ctx = await setupTest();

  // the index fills after the API starts
  await waitFor(async () => {
    const found = await ctx.readFound(query);

    expect(found[0]).toStrictEqual({ title, match: 'similar' });
  });
});

test('it lists an exact match first', async () => {
  const ctx = await setupTest();

  await waitFor(async () => {
    const found = await ctx.readFound('acme/harbour#13');

    expect(found[0]).toStrictEqual({ title: 'Bump the harbour kit', match: 'text' });
  });
});
