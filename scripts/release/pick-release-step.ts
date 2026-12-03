import { HOST_ASSET_NAME, SUMS_FILE_NAME } from './constants.ts';

export interface Release {
  id: number;
  tagName: string;
  isDraft: boolean;
  assetNames: readonly string[];
}

// `missing`: release-please made no published release of the tag. `upload`: the release holds
// neither file, or one of them, which the upload replaces. `check`: it holds both, and is never changed.
export type ReleaseStep =
  | { kind: 'missing' }
  | { kind: 'upload'; replace: boolean }
  | { kind: 'check' };

// Picks what a run of the host job does with the release that release-please made for its tag.
export function pickReleaseStep(releases: readonly Release[], tag: string): ReleaseStep {
  const published = releases.find((release) => release.tagName === tag && !release.isDraft);

  if (published === undefined) {
    return { kind: 'missing' };
  }

  const held = [HOST_ASSET_NAME, SUMS_FILE_NAME].filter((name) =>
    published.assetNames.includes(name),
  );

  if (held.length === 2) {
    return { kind: 'check' };
  }

  return { kind: 'upload', replace: held.length === 1 };
}
