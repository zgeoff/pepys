import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import invariant from 'tiny-invariant';
import { stopProcessGroup } from '../utils/stop-process-group.ts';

async function setupTest() {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const directory = await mkdtemp(join(tmpdir(), 'pepys-host-release-'));

  stack.defer(() => rm(directory, { recursive: true, force: true }));

  const binDirectory = join(directory, 'bin');
  const log = join(directory, 'gh.log');
  const releasesFile = join(directory, 'releases.json');
  const manifestFile = join(directory, 'release-please-manifest.json');
  const repository = join(directory, 'repo');

  // A stand-in gh on PATH: the release list prints GH_RELEASES, the tag's commit is GH_TAG_SHA, and
  // every call is logged.
  await Bun.write(
    join(binDirectory, 'gh'),
    `#!/bin/sh
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  "api --paginate") cat "$GH_RELEASES" ;;
  "api repos/"*) echo "$GH_TAG_SHA" ;;
  "release upload") ;;
esac
`,
  );

  await chmod(join(binDirectory, 'gh'), 0o755);

  const runProcess = async (
    command: readonly string[],
    cwd: string,
    env: Record<string, string | undefined>,
  ) => {
    const child = Bun.spawn([...command], {
      cwd,
      env,
      stdout: 'pipe',
      stderr: 'pipe',
      detached: true,
    });

    stack.defer(() => stopProcessGroup(child));

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    return { exitCode, stdout, stderr };
  };

  const git = async (args: readonly string[]) => {
    const result = await runProcess(
      [
        'git',
        '-c',
        'user.name=pepys-test',
        '-c',
        'user.email=pepys-test@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      repository,
      process.env,
    );

    invariant(result.exitCode === 0, result.stderr);

    return result.stdout.trim();
  };

  // the commit that release-please tagged, then a later merge that holds it
  await runProcess(
    ['git', 'init', '--quiet', '--initial-branch=main', repository],
    directory,
    process.env,
  );

  await git(['commit', '--quiet', '--allow-empty', '-m', 'chore: release 1.0.0']);

  const releaseCommit = await git(['rev-parse', 'HEAD']);

  await git(['commit', '--quiet', '--allow-empty', '-m', 'fix: trim the tide table']);

  const laterCommit = await git(['rev-parse', 'HEAD']);

  const runScript = async (fileName: string, env: Record<string, string>) => {
    const result = await runProcess(
      [process.execPath, join(import.meta.dir, fileName)],
      repository,
      {
        PATH: `${binDirectory}:${process.env['PATH'] ?? ''}`,
        GH_LOG: log,
        GH_RELEASES: releasesFile,
        GH_TAG_SHA: releaseCommit,
        ...env,
      },
    );

    return { exitCode: result.exitCode, stderr: result.stderr };
  };

  return {
    directory,
    releaseCommit,
    laterCommit,
    manifestFile,
    distDirectory: join(directory, 'dist'),
    writeReleases: (pages: unknown) => Bun.write(releasesFile, JSON.stringify(pages)),

    // writes the stored build into the dist folder and returns its digest
    writeStoredBuild: async (binaryText: string) => {
      const binary = join(directory, 'stored-pepys');

      await Bun.write(binary, binaryText);

      await runScript('write-host-asset.ts', {
        PEPYS_HOST_BINARY: binary,
        PEPYS_HOST_DIST_DIR: join(directory, 'dist'),
      });

      return new Bun.CryptoHasher('sha256').update(binaryText).digest('hex');
    },
    buildRelease: (assetNames: string[]) => ({
      id: 7,
      tag_name: 'v1.0.0',
      draft: false,
      assets: assetNames.map((name) => ({ name })),
    }),
    readLogLines: async () => {
      const text = await Bun.file(log).text();

      return text.trimEnd().split('\n');
    },
    writeManifest: (version: string) => Bun.write(manifestFile, JSON.stringify({ '.': version })),
    runScript: (env: Record<string, string>) =>
      runScript('publish-host-release.ts', {
        PEPYS_RELEASE_MANIFEST: manifestFile,
        GITHUB_SHA: releaseCommit,
        ...env,
      }),
  };
}

test('it uploads the stored asset and SHA256SUMS to a release that has neither', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toStrictEqual([
    'api --paginate --slurp repos/{owner}/{repo}/releases',
    'api repos/{owner}/{repo}/commits/v1.0.0 --jq .sha',
    `release upload v1.0.0 ${join(ctx.distDirectory, 'pepys-host-linux-x64')} ${join(ctx.distDirectory, 'SHA256SUMS')}`,
  ]);
});

test('it uploads only the file that a cut-off run left out', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64'])]]);

  await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  const lines = await ctx.readLogLines();

  expect(lines.at(-1)).toBe(`release upload v1.0.0 ${join(ctx.distDirectory, 'SHA256SUMS')}`);
});

test('it passes and attaches nothing when release-please made no release of the tag', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[{ id: 3, tag_name: 'v0.9.0', draft: false, assets: [] }]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toSatisfyAll((line: string) => !line.startsWith('release upload'));
});

test('it attaches nothing when the tag names a commit that the run does not hold', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    GH_TAG_SHA: ctx.laterCommit,
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toSatisfyAll((line: string) => !line.startsWith('release upload'));
});

// Merges that land together run once, on the last of them, so the tag names an earlier commit.
test('it attaches the host when the run tests a later commit that holds the tagged one', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    GITHUB_SHA: ctx.laterCommit,
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines.at(-1)).toStartWith('release upload v1.0.0 ');
});

test('it attaches the host to a release that release-please made before its job failed', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result.exitCode).toBe(0);

  const lines = await ctx.readLogLines();

  expect(lines.at(-1)).toStartWith('release upload v1.0.0 ');
});

test('it uploads nothing when the stored asset is not the build the job output', async () => {
  const ctx = await setupTest();

  await ctx.writeStoredBuild('the stored binary\n');
  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: 'f'.repeat(64),
  });

  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain('the stored host asset has SHA-256');

  const ghLogExists = await Bun.file(join(ctx.directory, 'gh.log')).exists();

  expect(ghLogExists).toBe(false);
});

test('it leaves a release that holds both files, and passes', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64', 'SHA256SUMS'])]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toSatisfyAll((line: string) => !line.startsWith('release upload'));
});

test('it fails with no PEPYS_RELEASE_MANIFEST', async () => {
  const ctx = await setupTest();

  const result = await ctx.runScript({
    PEPYS_RELEASE_MANIFEST: '',
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stderr:
      'needs PEPYS_RELEASE_MANIFEST, GITHUB_SHA, PEPYS_HOST_DIST_DIR and PEPYS_HOST_SHA256 set\n',
  });
});
