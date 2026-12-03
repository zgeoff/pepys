// Attaches the host asset and SHA256SUMS in PEPYS_HOST_DIST_DIR to the GitHub release of the version
// in the manifest at PEPYS_RELEASE_MANIFEST, when its tag names GITHUB_SHA. Any other run attaches
// nothing and passes. It never changes a release that holds both files: it checks they agree.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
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

const tagCommitOutput = await runGH(['api', `repos/{owner}/{repo}/commits/${tag}`, '--jq', '.sha']);

const tagCommit = tagCommitOutput.trim();

if (tagCommit !== commitSHA) {
  console.log(
    `the release ${tag} names ${tagCommit}, not the commit ${commitSHA} that this run built`,
  );

  process.exit(0);
}

if (step.kind === 'check') {
  const problems = await readPublishedProblems(tag);

  for (const problem of problems) {
    console.error(problem);
  }

  if (problems.length > 0) {
    console.error(`the published release ${tag} has files that disagree; delete them, then rerun`);
    process.exit(1);
  }

  console.log(`the release ${tag} holds the host already, and its files agree`);
  process.exit(0);
}

const replaceFlags = step.replace ? ['--clobber'] : [];

await runGH(['release', 'upload', tag, assetPath, sumsPath, ...replaceFlags]);

console.log(`attached ${HOST_ASSET_NAME} and ${SUMS_FILE_NAME} to ${tag}`);

async function readTag(path: string): Promise<string> {
  const manifest: unknown = await Bun.file(path).json();

  const version = isRecord(manifest) ? manifest['.'] : undefined;

  if (typeof version !== 'string' || version === '') {
    throw new TypeError(`${path} holds no version under "."`);
  }

  return `v${version}`;
}

async function readPublishedProblems(releaseTag: string): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), 'pepys-published-'));

  try {
    // a failed download stops the run here, so only files that arrived are judged
    await runGH([
      'release',
      'download',
      releaseTag,
      '--dir',
      directory,
      '--pattern',
      HOST_ASSET_NAME,
      '--pattern',
      SUMS_FILE_NAME,
    ]);

    const sumsFile = Bun.file(join(directory, SUMS_FILE_NAME));
    const asset = join(directory, HOST_ASSET_NAME);

    const hasSums = await sumsFile.exists();
    const hasAsset = await Bun.file(asset).exists();

    const sumsText = hasSums ? await sumsFile.text() : null;
    const assetSHA256 = hasAsset ? await readSHA256(asset) : null;

    return collectSumsProblems(sumsText, assetSHA256);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
