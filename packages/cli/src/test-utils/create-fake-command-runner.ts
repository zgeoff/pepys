import type {
  CommandResult,
  CommandRunner,
  RunOptions,
  RunningCommand,
  StartOptions,
} from '../commands/command-runner.ts';

// What the fake answers to each command that `matches` it. The first answer that matches wins.
export interface FakeAnswer {
  matches: (command: readonly string[]) => boolean;
  exitCode: number;
  stdout?: string;
  stderr?: string;

  // runs when a `run` command matches, to leave the files the real command would write
  effect?: (command: readonly string[]) => Promise<void>;

  // a started command that keeps running until it is killed, and then exits with `exitCode`
  runsUntilKilled?: boolean;
}

export interface RecordedCommand {
  kind: 'run' | 'start';
  command: readonly string[];
  options: RunOptions | StartOptions;
  signals: string[];
}

export interface FakeCommandRunner extends CommandRunner {
  recorded: RecordedCommand[];
}

// A command that no answer matches fails the test that ran it.
export function createFakeCommandRunner(answers: readonly FakeAnswer[]): FakeCommandRunner {
  const recorded: RecordedCommand[] = [];

  const pickAnswer = (command: readonly string[]): FakeAnswer => {
    const answer = answers.find((candidate) => candidate.matches(command));

    if (answer === undefined) {
      throw new Error(`the fake command runner has no answer for: ${command.join(' ')}`);
    }

    return answer;
  };

  return {
    recorded,
    run: async (command, options) => {
      const answer = pickAnswer(command);

      recorded.push({ kind: 'run', command, options, signals: [] });

      await answer.effect?.(command);

      const result: CommandResult = {
        exitCode: answer.exitCode,
        stdout: answer.stdout ?? '',
        stderr: answer.stderr ?? '',
      };

      return result;
    },
    start: (command, options) => {
      const answer = pickAnswer(command);
      const entry: RecordedCommand = { kind: 'start', command, options, signals: [] };

      recorded.push(entry);

      return startFakeCommand(answer, entry);
    },
  };
}

function startFakeCommand(answer: FakeAnswer, entry: RecordedCommand): RunningCommand {
  const exit = Promise.withResolvers<number>();
  let exitCode: number | null = null;

  const end = (): void => {
    exitCode = answer.exitCode;

    exit.resolve(answer.exitCode);
  };

  if (answer.runsUntilKilled !== true) {
    end();
  }

  return {
    exited: exit.promise,
    readExitCode: () => exitCode,
    kill: (signal) => {
      entry.signals.push(signal);

      if (exitCode === null) {
        end();
      }
    },
  };
}
