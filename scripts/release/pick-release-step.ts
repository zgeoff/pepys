import { HOST_ASSET_NAME, SUMS_FILE_NAME } from './constants.ts';

export interface Release {
  id: number;
  tagName: string;
  isDraft: boolean;
  assetNames: readonly string[];
}

// `missing`: release-please made no published release of the tag. `held`: the release holds both
// files, and is never changed. `upload`: the names of the files it lacks.
export type ReleaseStep =
  | { kind: 'missing' }
  | { kind: 'held' }
  | { kind: 'upload'; names: readonly string[] };

// Picks what a run of the host job does with the release that release-please made for its tag.
export function pickReleaseStep(releases: readonly Release[], tag: string): ReleaseStep {
  const published = releases.find((release) => release.tagName === tag && !release.isDraft);

  if (published === undefined) {
    return { kind: 'missing' };
  }

  const lacking = [HOST_ASSET_NAME, SUMS_FILE_NAME].filter(
    (name) => !published.assetNames.includes(name),
  );

  if (lacking.length === 0) {
    return { kind: 'held' };
  }

  return { kind: 'upload', names: lacking };
}
