import { expect } from 'bun:test';
import type { CommandRunner } from '../commands/command-runner.ts';
import type { FakeAnswer } from './create-fake-command-runner.ts';

const succeeds = [
  'bun',
  '-e',
  'process.stdout.write("out-text"); process.stderr.write("err-text")',
] as const;

const fails = ['bun', '-e', 'process.stderr.write("refused"); process.exit(3)'] as const;
const runsForever = ['bun', '-e', 'setInterval(() => {}, 1000)'] as const;

// What a fake answers so that the contract passes against it too.
export const commandRunnerContractAnswers: readonly FakeAnswer[] = [
  {
    matches: (command) => command === succeeds,
    exitCode: 0,
    stdout: 'out-text',
    stderr: 'err-text',
  },
  { matches: (command) => command === fails, exitCode: 3, stderr: 'refused' },
  { matches: (command) => command === runsForever, exitCode: 143, runsUntilKilled: true },
];

export interface ContractCase {
  title: string;
  check: (createRunner: () => CommandRunner) => Promise<void>;
}

// The cases that the fake and the real adapter of the `CommandRunner` port both pass, as the
// titles of `test.each` in a test file of each. Each command is one that every CI runner has:
// `bun -e`.
export const commandRunnerContract: readonly ContractCase[] = [
  {
    title: 'run gives the exit code and the output of a command that succeeds',
    check: async (createRunner) => {
      const result = await createRunner().run(succeeds, { env: process.env });

      expect(result).toEqual({ exitCode: 0, stdout: 'out-text', stderr: 'err-text' });
    },
  },
  {
    title: 'run gives the exit code and the output of a command that fails',
    check: async (createRunner) => {
      const result = await createRunner().run(fails, { env: process.env });

      expect(result).toEqual({ exitCode: 3, stdout: '', stderr: 'refused' });
    },
  },
  {
    title: 'start gives a child that exits once it is killed',
    check: async (createRunner) => {
      const child = createRunner().start(runsForever, { env: process.env, output: 'inherit' });

      expect(child.readExitCode()).toBeNull();

      child.kill('SIGTERM');

      const exitCode = await child.exited;

      expect(exitCode).not.toBe(0);
      expect(child.readExitCode()).toBe(exitCode);
    },
  },
];
