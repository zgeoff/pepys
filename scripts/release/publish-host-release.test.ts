import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stopProcessGroup } from '../utils/stop-process-group.ts';

async function setupTest() {
  const tagCommit = '1111111111111111111111111111111111111111';

  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const directory = await mkdtemp(join(tmpdir(), 'pepys-host-release-'));

  stack.defer(() => rm(directory, { recursive: true, force: true }));

  const binDirectory = join(directory, 'bin');
  const log = join(directory, 'gh.log');
  const releasesFile = join(directory, 'releases.json');
  const publishedDirectory = join(directory, 'published');
  const manifestFile = join(directory, 'release-please-manifest.json');

  // A stand-in gh on PATH: the release list prints GH_RELEASES, a download copies the files of
  // GH_PUBLISHED_DIR into the --dir folder or exits with GH_DOWNLOAD_EXIT when set, and every call
  // is logged.
  await Bun.write(
    join(binDirectory, 'gh'),
    `#!/bin/sh
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  "api --paginate") cat "$GH_RELEASES" ;;
  "api repos/"*) echo "$GH_TAG_SHA" ;;
  "release download")
    if [ -n "$GH_DOWNLOAD_EXIT" ]; then echo "HTTP 502" >&2; exit "$GH_DOWNLOAD_EXIT"; fi
    while [ $# -gt 0 ]; do
      if [ "$1" = --dir ]; then cp "$GH_PUBLISHED_DIR"/* "$2"/; fi
      shift
    done ;;
  "release upload") ;;
esac
`,
  );

  await chmod(join(binDirectory, 'gh'), 0o755);

  const runScript = async (fileName: string, env: Record<string, string>) => {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, fileName)], {
      env: {
        PATH: `${binDirectory}:${process.env['PATH'] ?? ''}`,
        GH_LOG: log,
        GH_RELEASES: releasesFile,
        GH_PUBLISHED_DIR: publishedDirectory,
        GH_TAG_SHA: tagCommit,

        // a failed gh call exits before the script removes its own temp folder
        TMPDIR: directory,
        ...env,
      },
      stdout: 'ignore',
      stderr: 'pipe',
      detached: true,
    });

    stack.defer(() => stopProcessGroup(child));

    const [stderr, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);

    return { exitCode, stderr };
  };

  return {
    directory,
    tagCommit,
    manifestFile,
    distDirectory: join(directory, 'dist'),
    publishedDirectory,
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
    writePublishedFiles: async (binaryText: string) => {
      const binary = join(directory, 'pepys');

      await Bun.write(binary, binaryText);

      return runScript('write-host-asset.ts', {
        PEPYS_HOST_BINARY: binary,
        PEPYS_HOST_DIST_DIR: publishedDirectory,
      });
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
        GITHUB_SHA: tagCommit,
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

test('it replaces the one file that a cut-off run uploaded', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64'])]]);

  await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  const lines = await ctx.readLogLines();

  expect(lines.at(-1)).toEndWith('SHA256SUMS --clobber');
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

test('it attaches nothing when the tag names a commit that the run did not build', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease([])]]);

  const result = await ctx.runScript({
    GITHUB_SHA: '2'.repeat(40),
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toSatisfyAll((line: string) => !line.startsWith('release upload'));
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

test('it leaves a release that holds both files, which agree, and passes', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64', 'SHA256SUMS'])]]);
  await ctx.writePublishedFiles('the binary of the first run\n');

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({ exitCode: 0, stderr: '' });

  const lines = await ctx.readLogLines();

  expect(lines).toSatisfyAll((line: string) => !line.startsWith('release upload'));
});

test('it fails a release whose asset disagrees with its SHA256SUMS', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64', 'SHA256SUMS'])]]);
  await ctx.writePublishedFiles('the binary of the first run\n');
  await Bun.write(join(ctx.publishedDirectory, 'pepys-host-linux-x64'), 'another binary\n');

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stderr: expect.stringContaining(
      'the published release v1.0.0 has files that disagree; delete them, then rerun',
    ),
  });
});

test('it fails without judging a release whose files it could not download', async () => {
  const ctx = await setupTest();
  const sha256 = await ctx.writeStoredBuild('the stored binary\n');

  await ctx.writeManifest('1.0.0');
  await ctx.writeReleases([[ctx.buildRelease(['pepys-host-linux-x64', 'SHA256SUMS'])]]);

  const result = await ctx.runScript({
    PEPYS_HOST_DIST_DIR: ctx.distDirectory,
    PEPYS_HOST_SHA256: sha256,
    GH_DOWNLOAD_EXIT: '1',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stderr: 'HTTP 502\ngh release download exited with 1\n',
  });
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
