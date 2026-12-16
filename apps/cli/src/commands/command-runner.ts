export type CommandEnvironment = Readonly<Record<string, string | undefined>>;

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunningCommand {
  // the exit code, once the command ends
  exited: Promise<number>;

  // null while the command runs
  readExitCode: () => number | null;
  kill: (signal: 'SIGTERM' | 'SIGKILL') => void;
}

export interface RunOptions {
  cwd?: string;
  env: CommandEnvironment;
}

export interface StartOptions {
  env: CommandEnvironment;
  output: 'inherit';
}

// How the CLI reaches a subprocess. `@pepys/command-subprocess` holds the real adapter, and
// `test-utils/create-fake-command-runner.ts` the fake.
export interface CommandRunner {
  // resolves once the command ends
  run: (command: readonly string[], options: RunOptions) => Promise<CommandResult>;
  start: (command: readonly string[], options: StartOptions) => RunningCommand;
}
