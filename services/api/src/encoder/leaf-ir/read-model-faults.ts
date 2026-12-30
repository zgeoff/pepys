import { join } from 'node:path';
import type { ModelFile } from './model-files.ts';
import { readFileSHA256 } from './read-file-sha256.ts';

// What is wrong with each pinned file in the folder: missing, or a SHA-256 that differs. Empty when
// every file matches.
export async function readModelFaults(
  folder: string,
  files: readonly ModelFile[],
): Promise<string[]> {
  const faults = await Promise.all(
    files.map(async (file) => {
      const sha256 = await readFileSHA256(join(folder, file.name));

      if (sha256 === null) {
        return `${file.name} is missing`;
      }

      return sha256 === file.sha256
        ? null
        : `${file.name} has SHA-256 ${sha256}, not ${file.sha256}`;
    }),
  );

  return faults.filter((fault) => fault !== null);
}
