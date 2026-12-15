// Packs every public package into PEPYS_PACK_DIR, once per run: the outside install check and the
// publish read the same tarballs. When GITHUB_OUTPUT is set, it writes `packed`, the JSON list of
// each tarball with its SHA-256, which the shared npm-publish.yml checks before it publishes.
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { buildPackedList } from './build-packed-list.ts';
import { readPublicPackages } from './read-public-packages.ts';
import { readSHA256 } from './read-sha256.ts';
import { runPackPackages } from './run-pack-packages.ts';

const destination = process.env['PEPYS_PACK_DIR'];

if (destination === undefined || destination === '') {
  console.error('needs PEPYS_PACK_DIR set');
  process.exit(1);
}

await mkdir(destination, { recursive: true });

const root = join(import.meta.dir, '..', '..');

const packages = await readPublicPackages(root);
const tarballs = await runPackPackages(packages, destination);

const digests = await Promise.all(
  Object.entries(tarballs).map(async ([name, tarball]) => {
    const sha256 = await readSHA256(tarball);

    return [name, sha256] as const;
  }),
);

const sha256s = Object.fromEntries(digests);

for (const tarball of Object.values(tarballs)) {
  console.log(tarball);
}

const outputFile = process.env['GITHUB_OUTPUT'];

if (outputFile !== undefined && outputFile !== '') {
  const packed = buildPackedList({ root, packages, tarballs, sha256s });

  await appendFile(outputFile, `packed=${JSON.stringify(packed)}\n`);
}
