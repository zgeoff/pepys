import { expect, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { consumerBuildManifestSchema } from '@pepys/schema';
import { stopProcessGroup } from '@pepys/stack/stop-process-group';
import { waitFor } from '@zgeoff/testing';
import { claimFreePorts } from '@zgeoff/testing/process';
import invariant from 'tiny-invariant';
import { writeBuildManifest } from '../src/build/write-build-manifest.ts';
import { buildDeploymentEnvironment } from '../src/test-utils/build-deployment-environment.ts';

// A second deployment beside the one the preload runs, on its own ports and store.
async function setupTest() {
  const hostBinary = process.env['PEPYS_HOST_BIN'];
  const consumersPath = process.env['PEPYS_CONSUMERS'];

  invariant(
    hostBinary !== undefined && consumersPath !== undefined,
    'run the e2e lane with bun run test:e2e, which preloads apps/cli/e2e/start-stack.ts',
  );

  // closes last-in, first-out, so the process stops before its store and consumers are removed
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-start-'));

  stack.defer(() => rm(storeDirectory, { recursive: true, force: true }));

  return {
    // The deployment's consumers.json cut down to the ledger consumer, so that a fresh host compiles
    // and catches up one module, not every one, before it runs. Building them all took up to 14.5 s
    // on CI, against the lane's 15 s limit.
    writeLedgerConsumers: async (): Promise<string> => {
      const manifestJSON: unknown = await Bun.file(consumersPath).json();

      const manifest = consumerBuildManifestSchema.parse(manifestJSON);
      const ledger = manifest.consumers.find((listed) => listed.name === 'ledger_account');

      invariant(ledger !== undefined, `expected the ledger consumer in ${consumersPath}`);

      const directory = await mkdtemp(join(tmpdir(), 'pepys-start-consumers-'));

      stack.defer(() => rm(directory, { recursive: true, force: true }));

      // the host refuses a module path outside the folder of consumers.json, so the module moves
      // with the file
      const modulePath = join(directory, ledger.path);

      await mkdir(dirname(modulePath), { recursive: true });
      await copyFile(join(dirname(consumersPath), ledger.path), modulePath);

      const written = await writeBuildManifest(directory, { ...manifest, consumers: [ledger] });

      invariant(written.ok, 'the manifest schema refuses the cut-down consumers.json');

      return written.value;
    },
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

      stack.defer(() => stopProcessGroup(child));

      return child;
    },
    hostBinary,
    storeDirectory,
  };
}

test('it removes the store and the cut-down consumers.json when the test finishes', async () => {
  const ctx = await setupTest();
  const consumersPath = await ctx.writeLedgerConsumers();

  onTestFinished(() => {
    expect([existsSync(ctx.storeDirectory), existsSync(dirname(consumersPath))]).toStrictEqual([
      false,
      false,
    ]);
  });
});

test('it exits 0 on SIGTERM once the host has stopped', async () => {
  const ctx = await setupTest();

  // one consumer keeps the host's start inside the test's limit; the CLI's stop is the same for one
  // consumer as for every one
  const start = ctx.runStart(ctx.hostBinary, claimFreePorts(1).take(), {
    PEPYS_CONSUMERS: await ctx.writeLedgerConsumers(),
  });

  const lines: string[] = [];

  // the host prints a line for the consumer once it made it current, after ingest and the API listen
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
    { intervalMs: 100, timeoutMs: 10_000, label: 'the host to make the ledger consumer current' },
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
