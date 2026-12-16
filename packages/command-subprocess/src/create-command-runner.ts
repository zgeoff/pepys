import type { CommandResult, CommandRunner, RunningCommand } from './types.ts';

// Runs commands on `Bun.spawn`.
export function createCommandRunner(): CommandRunner {
  return { run: runCommand, start: startCommand };
}

async function runCommand(
  ...[command, options]: Parameters<CommandRunner['run']>
): Promise<CommandResult> {
  const child = Bun.spawn([...command], {
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    env: { ...options.env },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  return { exitCode, stdout, stderr };
}

function startCommand(...[command, options]: Parameters<CommandRunner['start']>): RunningCommand {
  const child = Bun.spawn([...command], {
    env: { ...options.env },
    stdout: options.output,
    stderr: options.output,
  });

  // `child.exitCode` stays null for a child that a signal ended, so keep the code that `exited`
  // gave
  let ended: number | null = null;

  const exited = watchExit(child.exited, (code) => {
    ended = code;
  });

  return {
    exited,
    readExitCode: () => ended,
    kill: (signal) => {
      child.kill(signal);
    },
  };
}

async function watchExit(exited: Promise<number>, onExit: (code: number) => void): Promise<number> {
  const code = await exited;

  onExit(code);

  return code;
}
