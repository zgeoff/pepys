import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isRecord } from '@zgeoff/std';

export interface PublicPackage {
  name: string;
  version: string;
  folder: string;

  // each import path the package exports, such as `@pepys/kit/send`
  entries: readonly string[];
}

// the workspace folders that hold the packages npm ships from, as the root `package.json` lists them
const packageFolders = ['apps', 'services', 'modules', 'adapters', 'libs', 'testing'] as const;

// Reads every package under the workspace folders that is not private, in folder-name order. A folder
// with no `package.json`, such as the host crate, is skipped.
export async function readPublicPackages(root: string): Promise<PublicPackage[]> {
  const folders = await Promise.all(
    packageFolders.map(async (parent) => {
      const names = await readdir(join(root, parent), { withFileTypes: true });

      return names
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(root, parent, entry.name));
    }),
  );

  const candidates = await Promise.all(folders.flat().map((folder) => readManifest(folder)));

  const manifests = candidates
    .filter((candidate) => candidate !== undefined)
    .toSorted((left, right) => basename(left.folder).localeCompare(basename(right.folder)));

  return collectPublicPackages(manifests);
}

async function readManifest(
  folder: string,
): Promise<{ folder: string; manifest: unknown } | undefined> {
  const file = Bun.file(join(folder, 'package.json'));

  const exists = await file.exists();

  if (!exists) {
    return undefined;
  }

  const manifest: unknown = await file.json();

  return { folder, manifest };
}

export function collectPublicPackages(
  manifests: readonly { folder: string; manifest: unknown }[],
): PublicPackage[] {
  return manifests.flatMap((entry) => {
    const manifest = entry.manifest;

    if (!isRecord(manifest) || manifest['private'] === true) {
      return [];
    }

    const name = manifest['name'];
    const version = manifest['version'];

    if (typeof name !== 'string' || typeof version !== 'string') {
      throw new TypeError(`${entry.folder}/package.json is public and lacks a name or a version`);
    }

    return [
      { name, version, folder: entry.folder, entries: collectEntries(name, manifest['exports']) },
    ];
  });
}

function collectEntries(name: string, exports: unknown): string[] {
  if (!isRecord(exports)) {
    return [name];
  }

  return Object.keys(exports)
    .filter((subpath) => !subpath.includes('*'))
    .map((subpath) => (subpath === '.' ? name : `${name}/${subpath.slice(2)}`));
}
