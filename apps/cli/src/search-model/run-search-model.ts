import { writeSearchModel } from '@pepys/api';
import { writeStdout } from '@zgeoff/std';

interface SearchModelDependencies {
  fetch: (request: Request) => Promise<Response>;
  stderr: { write: (text: string) => unknown };
}

// Returns the exit code.
export async function runSearchModel(
  dependencies: SearchModelDependencies,
  folder: string,
): Promise<number> {
  try {
    const written = await writeSearchModel(folder, { fetch: dependencies.fetch });

    writeStdout(`${JSON.stringify({ folder, written })}\n`);

    return 0;
  } catch (error) {
    dependencies.stderr.write(`the model download failed: ${String(error)}\n`);

    return 1;
  }
}
