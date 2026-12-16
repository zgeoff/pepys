import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { systemClock } from '@zgeoff/std';
import { createFakeCommandRunner } from '../test-utils/create-fake-command-runner.ts';
import { runStart } from './run-start.ts';

function setupTest(environment: Record<string, string>) {
  const captured: string[] = [];
  const commands = createFakeCommandRunner([]);

  return {
    captured,
    commands,
    runStart: (file: string) =>
      runStart(
        {
          commands,
          environment,
          fetch: () => Promise.reject(new Error('no request expected')),
          clock: systemClock,
          stderr: {
            write: (text) => {
              captured.push(text);
            },
          },
        },
        { file },
      ),
  };
}

test('it writes the missing host binary line to the stderr it was given and exits 1', async () => {
  const ctx = setupTest({});

  const code = await ctx.runStart('unused.ts');

  expect(code).toBe(1);

  expect(ctx.captured).toStrictEqual([
    'pepys start needs PEPYS_HOST_BIN, the path of the host binary\n',
  ]);

  expect(ctx.commands.recorded).toStrictEqual([]);
});

test('it writes the line for a file that exports no deployment to the stderr it was given', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pepys-run-start-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  await Bun.write(join(folder, 'empty.ts'), 'export {};\n');

  const ctx = setupTest({ PEPYS_HOST_BIN: '/bin/pepys-host' });

  const code = await ctx.runStart(join(folder, 'empty.ts'));

  expect(code).toBe(1);
  expect(ctx.captured).toStrictEqual(['the file exports no Deployment and no Plugin\n']);
  expect(ctx.commands.recorded).toStrictEqual([]);
});
