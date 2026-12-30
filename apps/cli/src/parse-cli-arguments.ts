import type { Result } from '@pepys/kit';
import { usage as buildUsage, parseBuildArguments } from './build/parse-build-arguments.ts';
import type { BuildArguments } from './build/parse-build-arguments.ts';
import {
  parseSearchModelArguments,
  searchModelUsage,
} from './search-model/parse-search-model-arguments.ts';
import type { SearchModelArguments } from './search-model/parse-search-model-arguments.ts';
import { parseStartArguments, startUsage } from './start/parse-start-arguments.ts';
import type { StartArguments } from './start/parse-start-arguments.ts';

export type CLICommand =
  | { kind: 'build'; arguments: BuildArguments }
  | { kind: 'start'; arguments: StartArguments }
  | { kind: 'search-model'; arguments: SearchModelArguments };

export function parseCLIArguments(args: readonly string[]): Result<CLICommand, string> {
  if (args[0] === 'start') {
    const parsed = parseStartArguments(args);

    return parsed.ok ? { ok: true, value: { kind: 'start', arguments: parsed.value } } : parsed;
  }

  if (args[0] === 'build') {
    const parsed = parseBuildArguments(args);

    return parsed.ok ? { ok: true, value: { kind: 'build', arguments: parsed.value } } : parsed;
  }

  if (args[0] === 'search-model') {
    const parsed = parseSearchModelArguments(args);

    return parsed.ok
      ? { ok: true, value: { kind: 'search-model', arguments: parsed.value } }
      : parsed;
  }

  return { ok: false, failure: `${buildUsage}\n${startUsage}\n${searchModelUsage}` };
}
