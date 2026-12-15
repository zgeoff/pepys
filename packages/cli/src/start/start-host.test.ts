import { expect, test } from 'bun:test';
import { createFakeCommandRunner } from '../test-utils/create-fake-command-runner.ts';
import { startHost } from './start-host.ts';

function setupTest(hostExitCode: number) {
  const commands = createFakeCommandRunner([
    { matches: () => true, exitCode: hostExitCode, runsUntilKilled: true },
  ]);

  return {
    commands,
    startHost: () =>
      startHost({
        commands,
        hostBinary: '/bin/pepys-host',
        environment: { PEPYS_STORE_DIR: '/store' },
      }),
  };
}

test('it starts the host with run --up and the environment it was given', () => {
  const ctx = setupTest(0);

  ctx.startHost();

  expect(ctx.commands.recorded).toMatchObject([
    {
      kind: 'start',
      command: ['/bin/pepys-host', 'run', '--up'],
      options: { env: { PEPYS_STORE_DIR: '/store' }, output: 'inherit' },
    },
  ]);
});

test('it sends SIGTERM and reports a clean exit when the host exits 0', async () => {
  const ctx = setupTest(0);
  const part = ctx.startHost();

  const isClean = await part.stop();

  expect(ctx.commands.recorded[0]?.signals).toStrictEqual(['SIGTERM']);
  expect(isClean).toBe(true);
});

test('it reports an unclean exit when the host exits with another code', async () => {
  const ctx = setupTest(2);
  const part = ctx.startHost();

  const isClean = await part.stop();

  expect(isClean).toBe(false);
});

test('it sends no signal when the host has ended already', async () => {
  const commands = createFakeCommandRunner([{ matches: () => true, exitCode: 0 }]);
  const part = startHost({ commands, hostBinary: '/bin/pepys-host', environment: {} });

  const line = await part.ended;
  const isClean = await part.stop();

  expect(line).toBe('exited with 0');
  expect(isClean).toBe(true);
  expect(commands.recorded[0]?.signals).toStrictEqual([]);
});

test('it names the exit code of a host that ends on its own', async () => {
  const commands = createFakeCommandRunner([{ matches: () => true, exitCode: 7 }]);
  const part = startHost({ commands, hostBinary: '/bin/pepys-host', environment: {} });

  const line = await part.ended;

  expect(line).toBe('exited with 7');
});
