import type { Result } from '@pepys/kit';

export interface SearchModelArguments {
  folder: string;
}

export const searchModelUsage = 'usage: pepys search-model <model-folder>';

export function parseSearchModelArguments(
  args: readonly string[],
): Result<SearchModelArguments, string> {
  const [, folder, ...rest] = args;

  return folder === undefined || folder.startsWith('-') || rest.length > 0
    ? { ok: false, failure: searchModelUsage }
    : { ok: true, value: { folder } };
}
