import type { CommandEnvironment, CommandRunner } from '../commands/command-runner.ts';
import type { StartedPart } from './started-part.ts';

export interface HostParameters {
  commands: CommandRunner;
  hostBinary: string;
  environment: CommandEnvironment;
}

// The host is a child process, so a stop reads its exit code. The `exit` listener is the backstop
// for a process that ends with the host still running.
export function startHost(parameters: HostParameters): StartedPart {
  const child = parameters.commands.start([parameters.hostBinary, 'run', '--up'], {
    env: parameters.environment,
    output: 'inherit',
  });

  const killChild = (): void => {
    child.kill('SIGKILL');
  };

  process.on('exit', killChild);

  return {
    name: 'host',
    ended: describeExit(child.exited),
    stop: async () => {
      if (child.readExitCode() === null) {
        child.kill('SIGTERM');
      }

      const code = await child.exited;

      process.off('exit', killChild);

      return code === 0;
    },
  };
}

async function describeExit(exited: Promise<number>): Promise<string> {
  const code = await exited;

  return `exited with ${code}`;
}
