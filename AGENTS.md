# Agent Guidelines

pepys is a personal data hub: it ingests the owner's own data from pluggable sources as immutable
facts, builds entities and cross-source links from them, and serves them through typed queries and
MCP. The docs index is `docs/README.md`.

## Vision

Aim every design, build and review decision at these goals:

- pepys holds all your data, so you can make interesting observations across data sets that rarely
  meet.
- Any source can join, and its facts link up with every other source's.
- You can try a new way to read your data at any time, because pepys keeps every fact and rebuilds
  every table from them.
- An agent can ask pepys anything you can, and finds links you didn't think to look for.

## Required reading

Load the skill for a task before you start it: this file doesn't repeat its rules. The shared skills
are in your agent's own install. This repo's own skills are in `.agents/skills/`, and
`.claude/skills` links to that folder.

| Skill                  | Load before                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `architecture`         | adding a package, an edge between packages, an outside client library, a port or a contract       |
| `project-architecture` | the same, beside `architecture` — pepys's departures from it                                      |
| `code-style`           | writing, reviewing, or renaming any TypeScript                                                    |
| `project-code-style`   | the same, beside `code-style` — pepys's additions to it                                           |
| `testing`              | designing, writing, or reviewing tests                                                            |
| `project-testing`      | the same, beside `testing` — pepys's test regime                                                  |
| `docs-writing`         | writing or editing any committed prose: `docs/`, READMEs, this file, skills                       |
| `project-docs-writing` | the same, beside `docs-writing` — where spikes live and when they go                              |
| `skill-writing`        | writing or editing a skill under `.agents/skills/`                                                |
| `cold-read`            | checking a skill you wrote or changed, before its PR                                              |
| `deslop`               | editing the prose of a skill you wrote or changed, before its PR                                  |
| `ci-design`            | adding or changing a CI workflow, a required check, a package script CI runs, or a dependency pin |
| `project-ci-design`    | the same, beside `ci-design` — pepys's departures from it                                         |

When you write or edit a skill:

1. Load the `skill-writing`, `cold-read` and `deslop` skills from your agent's own install. This
   repo keeps no copy of them.
2. Do every step in the "Check it" section of the `skill-writing` skill. In its last step, fill in
   the `## Checks` section of the PR template.

## Repo structure

pepys is one Bun workspace and one Cargo workspace. The root package holds the repo tooling.

```text
apps/       clients that a person or an agent runs: the CLI and the telemetry forwarder
services/   deployed servers: the API, ingest, and the Rust host crate
modules/    one domain area each, with no I/O: the source plug-ins and enrichment
adapters/   one outside system each: the Turso store and the command subprocess
libs/       code that belongs to no domain: kit, contract and schema
testing/    packages that only tests import: the test kit, mock network, stack and ledger plug-in
research/   spikes, one Bun package each
scripts/    the repo tooling
docs/
  architecture/  how the built system works
  runbooks/      how to deploy and release
  design/        designs for work that is not built yet
  decisions/     numbered decision records
```

## Packages

- Every version lives once in the `workspaces.catalog` of the root `package.json`, as an exact pin.
  Depend on it from a package as `catalog:`.
- Name each package `@pepys/<folder>`. The one exception is the e2e lane's private plug-in in
  `apps/cli/e2e/fixtures/logbook-plugin/`, named `logbook-plugin` with no scope, as a plug-in
  outside the repo would be. Make a package public on npm when a plug-in, a deployment or another
  public package imports it, or a person installs it: `api`, `cli`, `command-subprocess`,
  `contract`, `ingest`, `kit`, `store-turso`, `schema`, `source-github`, `source-telemetry`,
  `telemetry-forwarder` and `testing`. Keep every other package private. A public package has:
  - no `private` field;
  - a `version`, a `license`, and `repository` with its `directory`;
  - a `files` list that leaves out tests and `test-utils`;
  - `publishConfig.access` of `public`, and a README.
- In a public package, import no private workspace package, and list each package that shipped code
  imports as a dependency, not a dev dependency. Leave out of its `files` list each test helper
  outside `test-utils`, such as the ingest fixture runners.
- Export `./src/index.ts` from each package, and give it no build step. When the tests of another
  workspace import a test helper of the package, also export
  `"./test-utils/*": "./src/test-utils/*.ts"`, and still leave the helpers out of its `files` list.
  A public package ships its TypeScript source for Bun: scriptc compiles a consumer from source, and
  `pepys build` copies a dependency's `src`. A plug-in's compiler checks that source with the
  plug-in's own options, so shipped code type-checks with the options in the
  [kit's README](libs/kit/README.md#configuration), and needs every type it uses from a dependency,
  never a peer.
- Give every public package the same version. release-please keeps a release pull request open, and
  the `release` job merges it once its checks pass. The pull request sets that version in each
  public `package.json` and in `.release-please-manifest.json`, and the main run of the merge tags
  `v<version>`. Add a new public package to
  [`release-please-config.json`](release-please-config.json), which lists each public
  `package.json`. [`main.yml`](.github/workflows/main.yml) packs each package once, installs the
  tarballs outside the repo, and publishes them to npm with provenance. Its `host-release` job
  attaches the host binary and its `SHA256SUMS` to the GitHub release whose tag points at the run's
  commit, through the shared release-assets workflow from zgeoff/tools. For the rules a deploy of
  that binary relies on, see [Fetch the host](docs/runbooks/deploying.md#3-fetch-the-host).
- `bun run check:outside-install` installs every public package into an empty folder outside the
  repo, type-checks a stub plug-in there, and runs a query test on the test store. It packs the
  packages first, or with `PEPYS_OUTSIDE_VERSION` set it installs that version from npm.
- A spike under `research/` is the exception to the catalog rule: it pins its own exact versions,
  because it records what it ran against.

## Crates

- `rust-toolchain.toml` pins the toolchain. A `RUSTUP_TOOLCHAIN` variable in the shell overrides the
  pin, so unset it before running cargo here.
- Every crate version lives once in `[workspace.dependencies]` of the root `Cargo.toml`, as an exact
  `=x.y.z` pin. Depend on it from a crate with `workspace = true`. `Cargo.lock` is committed.
- Pin each crate, and each Bun package, by the "Dependency exceptions" rule in the `ci-design`
  skill. For a crate you pin by hand, read the release age off crates.io yourself: `bun install`
  holds back only a Bun package younger than the `minimumReleaseAge` in `bunfig.toml`, and pepys
  sets no release age for cargo.
- Name each crate `pepys-<folder>`, take its edition, license and lints from the workspace, and set
  `[lints] workspace = true`.
- Use `thiserror` for errors at module boundaries, and return `Result` from every fallible function.
- For faster development builds on Linux, link with wild through your own `~/.cargo/config.toml`;
  the repo leaves the default linker in place, which release builds use.

## Commands

- Rerun the test files you're working on with `bun test <path>`, from the repo root, because the
  root `bunfig.toml` holds the test preload. The pre-push hook runs the related tests of the files
  you push, so don't run `bun run test:related` by hand first. Leave folders, lanes and whole suites
  to CI, because on a small host they are slow and can time out tests your change didn't break. rig
  refuses `bun run test` outside CI.
- `bun run format` fixes formatting.
- lefthook fixes the staged files before a commit. Before a push, it runs the chex baseline, which
  lints the files you changed, typechecks, runs their related tests and runs the docs checks. It
  also runs the repo's own jobs. Fix what it reports. Run the docs checks when a skill you load says
  to.
- Before a push, you may run `bun run lint` and `bun run typecheck` over the whole repo.
- Leave `bun run lint:full`, the type-aware pass with the type check, to CI. It can run out of
  memory on a small host.
- `cargo clippy --workspace --all-targets -- -D warnings` and `cargo nextest run` are the local Rust
  checks; `bacon` runs clippy on every save. CI also runs `cargo fmt --check`, `cargo shear`,
  `cargo deny check` and `cargo test --doc`, because nextest skips doctests.
- `bun run schema:generate` writes the generated files, and `bun run schema:check` writes nothing
  and exits 1 on a stale one. Neither needs Docker. The generated files are the store's Kysely types
  and each consumer's glue: its boundary file and its SQL schema. Both scripts build the glue with
  the same code as `pepys build <path-to-plug-in-file> [--check]` in `@pepys/cli`.
- `bun run consumers:build` runs `pepys build` on two deployments. It compiles each consumer of the
  repo's stub deployment, `scripts/stub-deployment.ts`, to `build/consumers/<name>/<hash>.wasm` and
  writes `build/consumers/consumers.json`. It writes the same for the e2e deployment,
  `apps/cli/e2e/fixtures/e2e-deployment.ts`, under `build/e2e-consumers/`. It needs zig 0.16.0 and
  wasm-tools 1.262.0, the version CI pins, at `PEPYS_ZIG_BIN` and `PEPYS_WASM_TOOLS_BIN`.
- `pepys start <deployment-file>`, a command of the CLI in `@pepys/cli`, runs a whole deployment.
  Ingest and the API run inside the `pepys start` process. The host binary, at `PEPYS_HOST_BIN`,
  runs as a child process with `run --up`. Set the variables that each part reads when it runs
  alone: the host's are in the `target/debug/pepys` bullet, and the API's are in the
  `serve-github-api.ts` bullet. On SIGINT or SIGTERM, or when one part ends, `pepys start` stops the
  other parts. It exits 0 after a signal when every part stopped cleanly, and 1 otherwise.
- `pepys search-model <model-folder>`, a command of the CLI, downloads the pinned files of the model
  that [search by meaning](docs/architecture/reads/search.md) runs, checks each SHA-256 and skips
  the files already right. `bun run search-model:e2e` fills `build/search-model`, which the e2e lane
  and `bun verify` read.
- `bun run test:e2e` runs the e2e tests of `apps/cli/e2e/` and `services/ingest/e2e/` against Garage
  and s2-lite in Docker. Its preload file, [`start-stack.ts`](apps/cli/e2e/start-stack.ts), seeds
  s2-lite and starts the e2e deployment with `pepys start` before the tests. The tests send facts in
  through ingest and read the rows through the API. To run the lane:
  1. Start Docker.
  2. Set `PEPYS_ZIG_BIN` and `PEPYS_WASM_TOOLS_BIN`.
  3. Run `bun run test:e2e:prepare`. It builds the host binary at `target/debug/pepys` and the
     consumers, and downloads the search model.
  4. Run `bun run test:e2e`.

  The `e2e` job in `main.yml` runs the lane on each merge to `main`. To run it on a branch before
  merge, dispatch `main.yml`: `gh workflow run main.yml --ref <branch> -f tests=e2e`.

- The host, `target/debug/pepys`, runs `up [<consumer>]`, `run [--up]` and `preview <consumer>` from
  the `consumers.json` at `PEPYS_CONSUMERS`, such as `build/consumers/consumers.json`, with the
  store at `PEPYS_STORE_DIR` and the S2 log at the `PEPYS_S2_` variables.
- For an unlisted consumer, use the host's `retire <consumer>` to release its tables and
  `purge <consumer>` to permanently delete its derived versions. Both need only `PEPYS_STORE_DIR`
  and `PEPYS_CONSUMERS`. Follow
  [Retire a consumer](docs/architecture/store/consumer-versions.md#retire-a-consumer).
- `bun run test:e2e:rust` runs the Rust e2e lane, the fact log and blob store fixtures on s2-lite
  and Garage, in a stack of its own, and the compiled ledger scope consumer through `pepys up`. It
  needs Docker, `cargo-nextest` and the consumers built. After the Rust tests, the script runs
  `bun run test:e2e:outside`. The `e2e` job runs `test:e2e:rust` after the Bun lane.
- `bun run test:e2e:outside` checks a deployment outside the repo. In an empty folder it installs
  every public package as `check:outside-install` does, runs `pepys build` on a stub deployment,
  compiles the deployment's API entry plain and minified and runs `passkeys` on each binary, and
  starts a host with `run --up` on s2-lite until each consumer is current. It needs Docker and the
  two tool variables. The host is `target/debug/pepys` by default, the binary at
  `PEPYS_OUTSIDE_HOST`, or, with `PEPYS_OUTSIDE_HOST_TAG=v<version>`, the release's
  `pepys-host-linux-x64`, which the check downloads and checks against the release's `SHA256SUMS`.
  To check a release, set `PEPYS_OUTSIDE_VERSION=<version>` and `PEPYS_OUTSIDE_HOST_TAG=v<version>`.
- `bun scripts/dev/serve-github-api.ts` starts the API, which serves oRPC under `/rpc`. It reads
  `PEPYS_STORE_DIR`, the store the host writes, `PEPYS_API_HOST`, which defaults to 127.0.0.1, and
  `PEPYS_API_PORT`, which defaults to 8081. With `PEPYS_SEARCH_MODEL_DIR`, a folder that
  `pepys search-model` filled, search also lists records by meaning, and the API then needs
  `ORT_DISABLE_TELEMETRY=1` in the environment that starts it. With `PEPYS_API_PUBLIC_URL` and
  `PEPYS_AUTH_DIR` set, it also serves MCP at `/mcp` behind the OAuth server in
  [OAuth server](docs/architecture/reads/access.md#mcp-read-access). It reads its
  [service clients](docs/runbooks/serving-mcp.md#add-or-rotate-a-service-client) from the file at
  `PEPYS_API_SERVICE_TOKENS_FILE`, and reads that file again on SIGHUP. Given `passkeys`, `clients`
  or `grants`, it runs that admin command on the OAuth server's database and exits.
- `bun scripts/dev/serve-github-ingest.ts` starts ingest for the GitHub plug-in alone, with the
  system clock and the global `fetch`. It reads the S2 variables in the
  [ingest README](services/ingest/README.md), and `PEPYS_GITHUB_WEBHOOK_SECRET`,
  `PEPYS_GITHUB_APP_ID` and `PEPYS_GITHUB_APP_PRIVATE_KEY`. Both `serve-github-*.ts` files are dev
  entries for the GitHub plug-in alone, not production entries. They sit in `scripts/dev/` because
  they read `process`, which only an app's or a service's entry point may do, and the lint rules do
  not judge `scripts/`.
- lefthook runs the light checks before a commit and a push. Leave the larger checks to CI.
