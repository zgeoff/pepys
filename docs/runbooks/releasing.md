# Releasing

pepys releases a version when its release pull request merges, and the `release` job merges that
pull request once its checks pass. A version is every public package on npm, plus the host binary on
the GitHub release of the version's tag. The host is the Rust process that runs a deployment (see
the [architecture overview](../architecture/overview.md)). Each merge to `main` runs
[`main.yml`](../../.github/workflows/main.yml), which tests the commit and then releases it. When
one of its release jobs fails, follow [When a job fails](#when-a-job-fails).

In this runbook, `<version>` is the version number with no leading `v`, such as `0.4.0`.

## Release a version

1. Merge a change to `main`.
2. Wait for the main run of the change to pass its tests.

   Expect: the run's `release` job opens or updates the release pull request that release-please
   keeps current. Its title is `chore(main): release <version>`. It sets `"version": "<version>"` in
   the `package.json` of each public package and in `.release-please-manifest.json`, and it writes
   `CHANGELOG.md`. Find the public packages under [Packages in AGENTS.md](../../AGENTS.md#packages).

3. Wait for the `release` job to merge the release pull request. The job waits up to 15 minutes for
   the pull request's checks.

   Expect: the pull request is merged. When a check failed or ran past the wait, the job leaves the
   pull request open and prints the reason. Fix a failed check on `main`. After a check that ran
   past the wait, GitHub merges the pull request when every check still running is a required one.
   In every other case, the next passing push run tries the merge again. To release sooner, merge
   the pull request yourself once its checks pass.

4. Wait for the main run of the merge, or of a later commit, to pass its tests.

   Expect: the run's `release` job tags the merge commit `v<version>` and makes the GitHub release
   of the tag. npm lists each public package at `<version>`. When the run tested the merge commit,
   its `host-release` job attaches `pepys-host-linux-x64` and `SHA256SUMS` to the GitHub release.
   When the run tested a later commit, `host-release` attaches nothing and warns. Then follow
   [The release has no host](#the-release-has-no-host).

5. Make sure that Docker runs, `PEPYS_ZIG_BIN` points at zig 0.16.0, and `PEPYS_WASM_TOOLS_BIN`
   points at wasm-tools 1.262.0.
6. Check the release outside the repo:

   ```bash
   PEPYS_OUTSIDE_VERSION=<version> PEPYS_OUTSIDE_HOST_TAG=v<version> bun run test:e2e:outside
   ```

   Expect: the script exits 0. The script installs the packages from npm into an empty folder,
   downloads the binary, checks the binary against `SHA256SUMS`, and runs a small deployment of its
   own on it.

When step 6 fails, the version is already on npm and GitHub. Fix the cause on `main`, and release
the next version.

## Publish a new package for the first time

CI publishes only a package that npm already has. Before you release a version that adds a public
package, add the package's `package.json` to `release-please-config.json`, then ask a person with
publish rights on the `@pepys` npm scope to do these steps:

1. From the package's folder, run `npm publish --access public`.

   Expect: npm lists the package.

2. On the package's settings page on npmjs.com, add a trusted publisher of type GitHub Actions, with
   this repo, the workflow file `main.yml` and the environment `release`. For the form, see npm's
   [trusted publishing](https://docs.npmjs.com/trusted-publishers) page.

## When a job fails

The release jobs of the main run are `release`, `publish` and `host-release`. They run on a push to
`main` only, after every test job passed or was skipped. A failed test job leaves the commit
unreleased, and the next passing push run releases it. When the failed run tested the merge of a
release pull request, the next passing push run tags the merge commit, and the release gets no host
(see [The release has no host](#the-release-has-no-host)). To run the tests on a branch before
merge, run `gh workflow run main.yml --ref <branch>`. A run on a branch never releases.

`publish` and `host-release` start after `release`, and neither waits for the other. One can fail
while the other succeeds. A version can then reach npm with no binary, or GitHub with no packages.

To re-run a job, open the workflow run in GitHub Actions, and re-run the failed job. A re-run uses
the same commit and the same stored builds, so it fixes only a cause outside the repo, such as an
npm outage. When the cause is in the code, fix it on `main`, and the next passing push run publishes
each package that npm lacks. npm never takes a second publish of one version, so leave a broken
version as it is.

### release fails

A failed `release` job skips `host-release`, even when release-please made the GitHub release before
the job failed. release-please can make the release while it updates the release pull request. When
the cause is outside the repo, re-run the failed jobs. The re-run also runs `host-release`, which
attaches the host when the tag points at the run's commit. When the tag points at another commit,
follow [The release has no host](#the-release-has-no-host).

When the run failed before the tag, merge nothing more into the release pull request, and re-run the
job. When release-please reports an untagged release whose merge commit it cannot tag, follow the
steps that the job prints.

### publish fails

When the cause is outside the repo, re-run the job. The re-run skips each package that npm already
has at `<version>`, and publishes the rest. The next passing push run does the same.

### host-release fails

`host-release` calls the shared release-assets workflow from zgeoff/tools. To learn which release
gets the files, and what to do when an upload fails part way, read the workflow's
[doc](https://github.com/zgeoff/tools/blob/main/docs/architecture/release-assets.md).

- **The job stopped during its upload.** Re-run the job. The re-run uploads each file the release
  lacks, then `SHA256SUMS`.
- **The job reports that a file fails its SHA-256, or that the SHA-256 of `SHA256SUMS` is wrong.**
  The artifact of the run does not hold the build that `host-build` output. Re-run the whole main
  run, never a lone job.
- **The job cannot find the stored host.** The artifact is kept for 14 days. Release the next
  version.
- **`host-build` reports that `pepys-host-linux-x64` needs a glibc newer than 2.35.** The failed
  `host-build` fails the run, so nothing releases. Every deploy host runs glibc 2.35 or later (see
  [Fetch the host](./deploying.md#3-fetch-the-host)). A dependency or toolchain update raised the
  glibc version the binary needs. Find that update in the commits since the last release, such as a
  bump in `Cargo.lock` or `rust-toolchain.toml`. Undo or replace the update on `main`.
- **The job reports that the release already holds a different file of the same name.** The job
  never replaces a file the release holds, and uploads no `SHA256SUMS`. When that file is the empty
  placeholder of an upload that failed part way, delete it from the GitHub release of the tag, then
  re-run the job. When it is a real host from an earlier run, leave it: a deploy may already use it.

### The release has no host

`host-release` attaches the host only when the release's tag points at the run's commit. When pushes
land close together, GitHub runs `main.yml` once, on the last of them, so the run that tags a
release can test a later commit. That run then attaches nothing, and its `host-release` warns. No
later run attaches the host to that release. Release the next version, and leave this one without a
host.
