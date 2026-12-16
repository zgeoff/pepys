import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConsumer } from '@pepys/kit';
import { createFakeCommandRunner } from '../test-utils/create-fake-command-runner.ts';
import type { FakeAnswer } from '../test-utils/create-fake-command-runner.ts';
import { compileConsumer } from './compile-consumer.ts';

async function setupTest(answers: readonly FakeAnswer[]) {
  const root = await mkdtemp(join(tmpdir(), 'pepys-compile-'));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  await mkdir(join(root, 'src/consumers'), { recursive: true });

  await Bun.write(join(root, 'package.json'), '{ "name": "tide-plugin", "type": "module" }');
  await Bun.write(join(root, 'src/consumers/tide-log.ts'), 'export {};\n');

  const commands = createFakeCommandRunner(answers);
  const entry = pathToFileURL(join(root, 'src/consumers/tide-log.ts'));

  return {
    commands,
    compile: () =>
      compileConsumer({
        consumer: defineConsumer({
          name: 'tide_log',
          entry,
          input: { mode: 'fact', streams: [] },
          tables: {},
          entityViews: [],
          reads: [],
          links: [],
        }),
        families: [],
        settings: undefined,
        out: join(root, 'build'),
        tools: {
          scriptc: '/tools/scriptc',
          scriptcRuntimePack: '/tools/runtime-pack',
          zig: '/tools/zig-0.16/zig',
          wasmTools: '/tools/wasm-tools',
        },
        commands,
        environment: { PATH: '/usr/bin', HARBOUR: 'quay' },
      }),
  };
}

test('it refuses a consumer that scriptc exits 1 on, with the output of scriptc', async () => {
  const ctx = await setupTest([
    { matches: (command) => command[0] === '/tools/scriptc', exitCode: 1, stderr: 'no such tide' },
  ]);

  const outcome = await ctx.compile();

  expect(outcome).toStrictEqual({
    ok: false,
    failure: 'scriptc refused tide_log:\nno such tide',
  });
});

test('it refuses a consumer that wasm-tools cannot print, with what wasm-tools wrote to stdout and stderr', async () => {
  const ctx = await setupTest([
    {
      matches: (command) => command[0] === '/tools/scriptc',
      exitCode: 0,
      effect: async (command) => {
        const modulePath = command[command.indexOf('-o') + 1] ?? '';

        await Bun.write(`${modulePath}.contract.json`, '{ "deterministic": true }');
      },
    },
    {
      matches: (command) => command[0] === '/tools/wasm-tools',
      exitCode: 3,
      stdout: 'reason',
      stderr: ' and detail',
    },
  ]);

  const outcome = await ctx.compile();

  expect(outcome).toStrictEqual({
    ok: false,
    failure: 'wasm-tools could not print tide_log:\nreason and detail',
  });
});

test('it runs scriptc through the runner with the environment it was given', async () => {
  const ctx = await setupTest([
    { matches: (command) => command[0] === '/tools/scriptc', exitCode: 1 },
  ]);

  await ctx.compile();

  const [recorded] = ctx.commands.recorded;

  expect(recorded?.kind).toBe('run');

  expect(recorded?.options.env).toMatchObject({
    HARBOUR: 'quay',
    SCRIPTC_TARGET: 'wasm32-wasi',
    SCRIPTC_RUNTIME_PACK: '/tools/runtime-pack',
    PATH: '/tools/zig-0.16:/usr/bin',
  });
});
