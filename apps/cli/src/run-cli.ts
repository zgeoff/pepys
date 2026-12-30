import { writeStdout } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { formatBuildOutcome } from './build/format-build-outcome.ts';
import { readBuildTools } from './build/read-build-tools.ts';
import { runBuild } from './build/run-build.ts';
import type { CommandEnvironment, CommandRunner } from './commands/command-runner.ts';
import { parseCLIArguments } from './parse-cli-arguments.ts';
import { runSearchModel } from './search-model/run-search-model.ts';
import { runStart } from './start/run-start.ts';

// What `main.ts` hands the CLI: the subprocess port and each read of the process or the network.
export interface CLIDependencies {
  commands: CommandRunner;
  environment: CommandEnvironment;
  fetch: (request: Request) => Promise<Response>;
  clock: Clock;
  stderr: { write: (text: string) => unknown };
}

// Returns the exit code.
export async function runCLI(
  dependencies: CLIDependencies,
  args: readonly string[],
): Promise<number> {
  const parsed = parseCLIArguments(args);

  if (!parsed.ok) {
    dependencies.stderr.write(`${parsed.failure}\n`);

    return 1;
  }

  if (parsed.value.kind === 'start') {
    return runStart(
      {
        commands: dependencies.commands,
        environment: dependencies.environment,
        fetch: dependencies.fetch,
        clock: dependencies.clock,
        stderr: dependencies.stderr,
      },
      { file: parsed.value.arguments.file },
    );
  }

  if (parsed.value.kind === 'search-model') {
    return runSearchModel(
      { fetch: dependencies.fetch, stderr: dependencies.stderr },
      parsed.value.arguments.folder,
    );
  }

  const outcome = await runBuild({
    ...parsed.value.arguments,
    tools: readBuildTools(dependencies.environment),
    commands: dependencies.commands,
    environment: dependencies.environment,
  });

  const formatted = formatBuildOutcome(outcome);

  if (formatted.exitCode === 0) {
    writeStdout(formatted.text);
  } else {
    dependencies.stderr.write(formatted.text);
  }

  return formatted.exitCode;
}
