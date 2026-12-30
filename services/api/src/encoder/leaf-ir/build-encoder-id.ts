import type { ModelFile } from './model-files.ts';

// Names the model by the checksums of its files and by the rules that shape a record's vector, so a
// vector made any other way never passes for one of these.
export function buildEncoderID(files: readonly ModelFile[], rules: string): string {
  const hasher = new Bun.CryptoHasher('sha256');

  hasher.update(`${rules}\n`);

  for (const file of files) {
    hasher.update(`${file.name} ${file.sha256}\n`);
  }

  return `leaf-ir-${hasher.digest('hex').slice(0, 16)}`;
}
