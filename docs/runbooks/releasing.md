# Releasing

Check npm and GitHub for the same version before telling anyone to deploy. If a package or host file
is missing, check the push run for the release merge to find what failed. If you're adding a public
package, set up npm before you merge.

## Publish a package for the first time

Complete these steps before merging the change that makes the package public.

1. Add the package's manifest to [release-please's config](../../release-please-config.json) so the
   release pull request bumps its version with the other packages. From the repo root, run
   `npm-first-publish check <package-dir> main.yml` to save the owner's publish plan.

   When you first publish the package, you make it public and can never reuse that version on npm.

2. Ask the owner or an approved publisher for the `@pepys` scope to run `npm-first-publish` with no
   arguments in their terminal. Have them answer npm's prompts. Confirm that
   `npm view <package-name>` finds the package. If the publish stops partway, check npm before
   asking the publisher to retry the packages still missing.

3. Once npm has the package, ask the publisher to add a GitHub Actions trusted publisher for
   `zgeoff/pepys`, workflow `main.yml`, environment `release`, with permission to run `npm publish`.
   Have the publisher confirm that npm saved the settings before you merge. If npm has the package
   from a previous attempt, resume here. See
   [npm's trusted publishing setup](https://docs.npmjs.com/trusted-publishers/).

## Release a version

When you merge the release pull request, you start publishing the release to npm and GitHub. npm
never accepts replacement files for a published version.

1. With the owner's approval, merge the change to `main`. A passing
   [Main push run](../../.github/workflows/main.yml) opens or updates the release pull request. The
   workflow merges that pull request once its checks pass. If it stays open, check the job log and
   fix failing checks on `main`. If you need a manual merge, wait for green checks and get the
   owner's approval for that pull request.

2. Find the push run for the release merge. Verify that the tag points at the merge commit. CI
   publishes only files from the tagged commit. Check npm for every public package at that version
   and GitHub for `pepys-host-linux-x64` and `SHA256SUMS`. If anything is missing, follow
   [The release has no host](#the-release-has-no-host).

3. Set up the [outside deployment prerequisites](../../AGENTS.md#commands). Run the check with the
   same version for the npm packages and the host.

   ```bash
   PEPYS_OUTSIDE_VERSION=<version> PEPYS_OUTSIDE_HOST_TAG=v<version> bun run test:e2e:outside
   ```

   Recommend the release for deployment only if the check exits with code `0`. If the check finds a
   defect in the published files, fix it on `main` and release the next version.

## The release has no host

If npm is missing packages or GitHub is missing either host file, use the push run for the release
merge to find the cause.

1. Compare npm and the [GitHub release](https://github.com/zgeoff/pepys/releases) with the commit
   tested by the push run. If the tag is missing, check whether a failed prerequisite kept `release`
   from running. If `release` ran, check its log for tag recovery instructions before retrying.

2. If a temporary failure or a publisher setting stopped the push run for the release merge, fix the
   cause. While the artifacts are still available, retry the failed jobs in the same run. Expect CI
   to skip published npm versions and keep matching host files. Check npm and GitHub again, then run
   the outside deployment check.

   If a later run tags the release merge, retry publishing in the original run while its artifacts
   are available.

3. Fix the cause on `main` and release the next version if you can't retry the push run for the
   release merge, the stored artifacts are missing or fail verification, or GitHub holds a
   conflicting host file. If the host build raised the glibc requirement, undo or replace the
   dependency or toolchain update that raised it. Keep deployments on a complete version until the
   replacement passes the outside check. See [Fetch the host](./deploying.md#3-fetch-the-host).
