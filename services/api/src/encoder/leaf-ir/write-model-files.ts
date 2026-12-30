import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { ModelFile } from './model-files.ts';
import { readFileSHA256 } from './read-file-sha256.ts';

interface WriteModelFilesOptions {
  folder: string;
  files: readonly ModelFile[];
  fetch: (request: Request) => Promise<Response>;
}

// Downloads each pinned file that the folder does not already hold with its SHA-256. A file appears
// under its name whole and checked, or not at all. Returns the names it downloaded.
export async function writeModelFiles(options: WriteModelFilesOptions): Promise<string[]> {
  const written: string[] = [];

  for (const file of options.files) {
    const path = join(options.folder, file.name);

    const held = await readFileSHA256(path);

    if (held === file.sha256) {
      continue;
    }

    await writeModelFile(options.fetch, file, path);

    written.push(file.name);
  }

  return written;
}

async function writeModelFile(
  fetch: WriteModelFilesOptions['fetch'],
  file: ModelFile,
  path: string,
): Promise<void> {
  const response = await fetch(new Request(file.url));

  if (!response.ok) {
    throw new Error(`${file.url} answered HTTP ${response.status}`);
  }

  const downloaded = await response.arrayBuffer();

  const bytes = new Uint8Array(downloaded);
  const sha256 = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

  if (sha256 !== file.sha256) {
    throw new Error(`${file.url} has SHA-256 ${sha256}, not ${file.sha256}`);
  }

  await mkdir(dirname(path), { recursive: true });

  // a folder of its own, so a download that overlaps another never renames a half-written file
  const temporary = await mkdtemp(join(dirname(path), '.download-'));

  try {
    const whole = join(temporary, basename(path));

    await Bun.write(whole, bytes);

    await rename(whole, path);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
