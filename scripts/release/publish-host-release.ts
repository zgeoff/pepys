// Attaches each of the host asset and SHA256SUMS in PEPYS_HOST_DIST_DIR that the release of the
// manifest's version lacks, when GITHUB_SHA holds the tagged commit. Run it in a checkout with both
// commits. Any other run attaches nothing and passes.
import { join } from 'node:path';
import { isRecord } from '../utils/is-record.ts';
import { collectSumsProblems } from './collect-sums-problems.ts';
import { HOST_ASSET_NAME, SUMS_FILE_NAME } from './constants.ts';
import { pickReleaseStep } from './pick-release-step.ts';
import type { Release } from './pick-release-step.ts';
import { readSHA256 } from './read-sha256.ts';

const manifestPath = process.env['PEPYS_RELEASE_MANIFEST'];
const commitSHA = process.env['GITHUB_SHA'];
const distDirectory = process.env['PEPYS_HOST_DIST_DIR'];
const expectedSHA256 = process.env['PEPYS_HOST_SHA256'];

if (
  manifestPath === undefined ||
  manifestPath === '' ||
  commitSHA === undefined ||
  commitSHA === '' ||
  distDirectory === undefined ||
  distDirectory === '' ||
  expectedSHA256 === undefined ||
  expectedSHA256 === ''
) {
  console.error(
    'needs PEPYS_RELEASE_MANIFEST, GITHUB_SHA, PEPYS_HOST_DIST_DIR and PEPYS_HOST_SHA256 set',
  );

  process.exit(1);
}

const tag = await readTag(manifestPath);

const assetPath = join(distDirectory, HOST_ASSET_NAME);
const sumsPath = join(distDirectory, SUMS_FILE_NAME);

const storedSHA256 = await readSHA256(assetPath);

if (storedSHA256 !== expectedSHA256) {
  console.error(`the stored host asset has SHA-256 ${storedSHA256}, not ${expectedSHA256}`);
  process.exit(1);
}

const storedSums = await Bun.file(sumsPath).text();

const storedProblems = collectSumsProblems(storedSums, storedSHA256);

for (const problem of storedProblems) {
  console.error(problem);
}

if (storedProblems.length > 0) {
  process.exit(1);
}

// gh fills in {owner}/{repo} from GH_REPO
const releasesJSON = await runGH(['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/releases']);

const step = pickReleaseStep(parseReleases(releasesJSON), tag);

if (step.kind === 'missing') {
  console.log(`release-please made no published release of ${tag}, so there is no host to attach`);
  process.exit(0);
}

if (step.kind === 'held') {
  console.log(`the release ${tag} holds the host already`);
  process.exit(0);
}

const tagCommitOutput = await runGH(['api', `repos/{owner}/{repo}/commits/${tag}`, '--jq', '.sha']);

const tagCommit = tagCommitOutput.trim();

// Merges that land together test only the last of them, so the run of the tagged commit may never
// come. A later run holds the tagged commit and attaches instead.
if (!(await probeAncestor(tagCommit, commitSHA))) {
  console.log(`the release ${tag} names ${tagCommit}, which the commit ${commitSHA} does not hold`);
  process.exit(0);
}

await runGH(['release', 'upload', tag, ...step.names.map((name) => join(distDirectory, name))]);

console.log(`attached ${step.names.join(' and ')} to ${tag}`);

async function readTag(path: string): Promise<string> {
  const manifest: unknown = await Bun.file(path).json();

  const version = isRecord(manifest) ? manifest['.'] : undefined;

  if (typeof version !== 'string' || version === '') {
    throw new TypeError(`${path} holds no version under "."`);
  }

  return `v${version}`;
}

// `git merge-base --is-ancestor` exits 0 when the first commit is an ancestor of the second, or the
// same commit, and 1 when it is not.
async function probeAncestor(ancestor: string, descendant: string): Promise<boolean> {
  const child = Bun.spawn(['git', 'merge-base', '--is-ancestor', ancestor, descendant], {
    stdout: 'ignore',
    stderr: 'inherit',
  });

  const exitCode = await child.exited;

  if (exitCode !== 0 && exitCode !== 1) {
    console.error(`git merge-base exited with ${exitCode}`);
    process.exit(1);
  }

  return exitCode === 0;
}

async function runGH(args: string[]): Promise<string> {
  const child = Bun.spawn(['gh', ...args], { stdout: 'pipe', stderr: 'inherit' });

  const [output, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);

  if (exitCode !== 0) {
    console.error(`gh ${args.slice(0, 2).join(' ')} exited with ${exitCode}`);
    process.exit(1);
  }

  return output;
}

// `--slurp` wraps the pages of the list in one array
function parseReleases(text: string): Release[] {
  const pages: unknown = JSON.parse(text);

  if (!Array.isArray(pages)) {
    throw new TypeError('gh api --slurp prints an array of pages');
  }

  const pageList: readonly unknown[] = pages;
  const releases = pageList.flat();

  return releases.map((release) => {
    if (
      !isRecord(release) ||
      typeof release['id'] !== 'number' ||
      typeof release['tag_name'] !== 'string' ||
      typeof release['draft'] !== 'boolean'
    ) {
      throw new TypeError('GitHub gives each release an id, a tag_name and a draft flag');
    }

    const assets: unknown = release['assets'];
    const assetList: readonly unknown[] = Array.isArray(assets) ? assets : [];

    return {
      id: release['id'],
      tagName: release['tag_name'],
      isDraft: release['draft'],
      assetNames: assetList.flatMap((asset) =>
        isRecord(asset) && typeof asset['name'] === 'string' ? [asset['name']] : [],
      ),
    };
  });
}
