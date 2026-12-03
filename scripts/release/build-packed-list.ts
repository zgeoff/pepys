import { basename, relative } from 'node:path';
import type { PublicPackage } from './read-public-packages.ts';

export interface PackedEntry {
  // the package's folder, relative to the repo root, such as `packages/kit`
  folder: string;
  name: string;
  version: string;

  // the tarball's path, relative to the folder that holds the tarballs
  file: string;
  sha256: string;
}

export interface PackedListInput {
  root: string;
  packages: readonly PublicPackage[];

  // the path of each tarball and its digest, by package name
  tarballs: Readonly<Record<string, string>>;
  sha256s: Readonly<Record<string, string>>;
}

// Lists each tarball with its digest, in the shape that the shared npm-publish.yml reads: it checks
// each downloaded tarball against this list before it publishes.
export function buildPackedList(input: PackedListInput): PackedEntry[] {
  return input.packages.map((pkg) => {
    const tarball = input.tarballs[pkg.name];
    const sha256 = input.sha256s[pkg.name];

    if (tarball === undefined || sha256 === undefined) {
      throw new Error(`${pkg.name} has no packed tarball or digest`);
    }

    return {
      folder: relative(input.root, pkg.folder),
      name: pkg.name,
      version: pkg.version,
      file: basename(tarball),
      sha256,
    };
  });
}
