import { expect, onTestFinished, test } from 'bun:test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stopProcessGroup } from '@pepys/stack/stop-process-group';
import { waitFor } from '@zgeoff/testing';
import { claimFreePorts } from '@zgeoff/testing/process';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { buildDeploymentEnvironment } from '../src/test-utils/build-deployment-environment.ts';

// A second deployment beside the one the preload runs, on its own ports and store.
async function setupTest() {
  const hostBinary = process.env['PEPYS_HOST_BIN'];
  const builtConsumers = process.env['PEPYS_CONSUMERS'];

  invariant(
    hostBinary !== undefined && builtConsumers !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-start-'));

  onTestFinished(() => rm(storeDirectory, { recursive: true, force: true }));

  const listedConsumer = z.looseObject({ name: z.string(), path: z.string() });

  const consumersFile = z
    .string()
    .transform((text): unknown => JSON.parse(text))
    .pipe(z.looseObject({ consumers: z.array(listedConsumer) }));

  return {
    runStart: (
      host: string,
      ingestPort = claimFreePorts(1).take(),
      overrides: Readonly<Record<string, string>> = {},
    ) => {
      const child = Bun.spawn(
        [
          'bun',
          join(import.meta.dir, '../src/main.ts'),
          'start',
          join(import.meta.dir, 'fixtures/e2e-deployment.ts'),
        ],
        {
          env: {
            ...buildDeploymentEnvironment({
              base: process.env,
              hostBinary: host,
              ingestPort,
              apiPort: claimFreePorts(1).take(),
              storeDirectory,
            }),
            ...overrides,
          },
          stdout: 'pipe',
          stderr: 'pipe',
          detached: true,
        },
      );

      onTestFinished(() => stopProcessGroup(child));

      return child;
    },

    // a consumers file with only the named consumer, so the host compiles one module
    writeConsumersFile: async (name: string): Promise<string> => {
      const path = join(storeDirectory, 'consumers.json');

      const text = await readFile(builtConsumers, 'utf8');

      const built = consumersFile.parse(text);
      const consumer = built.consumers.find((listed) => listed.name === name);

      invariant(consumer !== undefined, `the e2e deployment lists no consumer ${name}`);

      // the host refuses a module outside the folder of its consumers file
      await cp(join(dirname(builtConsumers), consumer.path), join(storeDirectory, consumer.path));
      await writeFile(path, JSON.stringify({ ...built, consumers: [consumer] }));

      return path;
    },
    hostBinary,
  };
}

test('it exits 0 on SIGTERM once the host has stopped', async () => {
  const ctx = await setupTest();

  const start = ctx.runStart(ctx.hostBinary, undefined, {
    PEPYS_CONSUMERS: await ctx.writeConsumersFile('ledger_account'),
  });

  const lines: string[] = [];

  // the host prints a line once it has made the consumer current, after ingest and the API listen
  const reading = (async () => {
    for await (const chunk of start.stdout) {
      lines.push(new TextDecoder().decode(chunk));
    }
  })();

  await waitFor(
    () => {
      expect(lines.join('')).toContain('ledger_account');

      return Promise.resolve();
    },
    { intervalMs: 100, timeoutMs: 30_000, label: 'the host to make the consumers current' },
  );

  start.kill('SIGTERM');

  const exitCode = await start.exited;

  await reading;

  expect(exitCode).toBe(0);
});

test('it exits 0 on SIGTERM while ingest still waits on the fact log', async () => {
  const ctx = await setupTest();

  // an S2 endpoint that takes each request and never answers, so ingest's startup stays pending
  const never = Promise.withResolvers<Response>();
  const holdRequest = (): Promise<Response> => never.promise;
  const silent = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: holdRequest });

  onTestFinished(() => silent.stop(true));

  const start = ctx.runStart(ctx.hostBinary, claimFreePorts(1).take(), {
    PEPYS_S2_ENDPOINT: `http://127.0.0.1:${silent.port}`,
  });

  await waitFor(
    () => {
      expect(silent.pendingRequests).toBeGreaterThan(0);

      return Promise.resolve();
    },
    { intervalMs: 50, timeoutMs: 10_000, label: 'ingest to call the fact log' },
  );

  start.kill('SIGTERM');

  // a pending startup request that keeps the CLI alive runs into the test's time limit
  const exitCode = await start.exited;

  expect(exitCode).toBe(0);
});

test('it exits 1 when ingest cannot listen, and leaves no timer to keep it alive', async () => {
  const ctx = await setupTest();

  const taken = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data: () => {} } });

  onTestFinished(() => {
    taken.stop(true);
  });

  const start = ctx.runStart(ctx.hostBinary, taken.port);

  // a CLI left alive by a pull timer runs into the test's time limit
  const exitCode = await start.exited;

  expect(exitCode).toBe(1);
});
