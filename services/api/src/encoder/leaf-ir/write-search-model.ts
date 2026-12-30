import { modelFiles } from './model-files.ts';
import { writeModelFiles } from './write-model-files.ts';

interface WriteSearchModelOptions {
  fetch: (request: Request) => Promise<Response>;
}

// Fills a folder with the model that search by meaning runs, for `PEPYS_SEARCH_MODEL_DIR` to name.
// Returns the names of the files it downloaded.
export function writeSearchModel(
  folder: string,
  options: WriteSearchModelOptions,
): Promise<string[]> {
  return writeModelFiles({ folder, files: modelFiles, fetch: options.fetch });
}
