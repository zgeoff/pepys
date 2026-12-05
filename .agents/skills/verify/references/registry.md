# The verify registry

Edit the globs in [`feature-paths.ts`](../../../../scripts/verify/feature-paths.ts) and
[`core-paths.ts`](../../../../scripts/verify/core-paths.ts). Write each glob relative to the repo
root. Edit the rest of a feature, such as its name and summary, in
[`create-verify-registry.ts`](../../../../scripts/verify/create-verify-registry.ts). The registry
reads each feature's `paths` from `featurePaths` and passes `ignoredPaths` to `.ignore()`. It uses
no `.shared()` list. `ignoredPaths` lives in `feature-paths.ts`.

`featurePaths` builds each feature's `paths` from these lists:

- `corePaths`, the globs that every journey runs, such as the host, the stack, the kit, and the part
  of ingest and the API that every send and every query goes through. It also holds each file that
  the app reads but that you can't trace to a journey. It holds the files of the `local` app that
  start the host and the stack, and the MCP client that mints the service token's digest. Each entry
  has a comment on why it is there.
- the feature's own paths, the globs for the folders and files that its journey runs, such as
  `packages/source-telemetry/**` or the OAuth server in `packages/api`.
- `verifyToolPaths`, the globs for the verify tool's CLI, commands, registry, path map and doctor,
  and for the files of the `local` app that only read the store, such as the SQLite driver of
  `db query`.

Name each package in one of these lists or in `ignoredPaths`. Nothing reads a `package.json` or
globs over every package, so a package that no list names stays unmapped and the gate fails on it
until you place it.

`smokeFeatures` holds the journeys that every run of the app needs. A smoke feature's `paths` hold
`corePaths` and every feature's own paths. Every other feature holds only its own paths, so a change
to a core file runs only the smoke journeys. The first smoke feature also holds `verifyToolPaths`,
so a change to the verify tool runs that journey alone.

A journey reaches a path when its sends, its reads or its `caught-up` run that path. Ingest, the API
and the host load every plug-in at start-up, and `bun verify doctor` runs before every journey, but
neither makes a path core. Give a plug-in's part that only start-up loads, such as a GitHub event
family that no journey sends, to each feature whose journey sends to that plug-in, because only
those journeys run the plug-in's code. A change that breaks start-up or `doctor` still fails each
journey that the change flags.

1. Put each path in the list for the journeys that reach it:
   - Add a path that one journey or a few reach to the own paths of those features.
   - Add a path that every journey reaches, by that rule, to `corePaths`, with a comment on why.
   - Add a file that the running app reads, but that you can't trace to a journey, to `corePaths`. A
     smoke run costs less than a missed feature.
   - Add a file that the running app never reads, such as a test or a test helper, to
     `ignoredPaths`. Ignore code that no journey reaches too, such as `pepys start`, which the
     `local` app replaces with its own start. `bun verify gate` never asks for a verdict on a change
     to an ignored file, even when a feature's glob matches it too.
   - Add a verify helper that shapes the app that `bun verify up` starts to `corePaths`, and the
     rest of the verify tool to `verifyToolPaths`.
   - When you add a package, add it to a list, and add its `package.json` to `ignoredPaths` by name.
     Never use `**/package.json`, which would also hide a new package's manifest from the gate.
2. For each glob you add to `corePaths` or a feature, check that an entry in
   [`skill-gate.json`](../../../../.claude/skill-gate.json) matches it, such as
   `{ "match": "packages/cli/e2e/fixtures/**", "skills": ["verify"] }`. With the entry, the
   skill-gate hook blocks an edit to a matching file until the agent loads this skill. The hook is a
   separate check from `bun verify gate`. For a glob you remove, delete an entry that only it used.
3. Run `bun test scripts/verify/feature-paths.test.ts`. Expect: the test passes. It fails when:
   - a tracked file that a feature holds matches no `verify` entry in `skill-gate.json`;
   - a sample file flags other features than the test expects;
   - a tracked file matches no feature or ignore glob;
   - a folder under `packages/` is in no list.

   Fix the glob or the entry named in the failure, and run the test again. When you move a path on
   purpose, change the features that the test expects for its sample file.

Put the globs and the features in any order, except the first entry of `smokeFeatures`, which holds
`verifyToolPaths`. A changed file that no ignore glob matches counts for every feature whose glob
matches it. Apart from the first smoke feature, the order of the features sets only the row order of
`bun verify features` and the report.

After you add a feature, write its file under `references/`, and run the steps in
[Edit the skill and the registry](../SKILL.md#edit-the-skill-and-the-registry).
