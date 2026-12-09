---
name: verify
description:
  'Uses pepys the way a user would with `bun verify`: sends signed GitHub webhooks, telemetry and
  logbook voyages to the real ingest, host and API, reads the results through the API and MCP, and
  records the verdict that says what you checked. Load it before you check a change in the running
  app, drive a feature, or put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:30ce0ee0904c'
  wringer-command: bun verify
---

# Verify pepys

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict of what you checked. Publish the report to the PR, and hand back its link and each feature
you could not check.

## Key rules

- [Check a change](#check-a-change): drive what your change touches, `done`, then publish.
- [What counts as proof](#what-counts-as-proof): the user's path, with trigger and end state.
- [Drive this app](#drive-this-app): this repo's targets, conventions and baseline.

## References

- [Features](references/features.md): to find the feature your change touches, by area.
- [Edit the skill](references/edit-the-skill.md): before you write or fix a map, or edit this skill
  or the registry.
- [When it goes wrong](references/when-it-goes-wrong.md): when a command fails, a feature misbehaves
  or `done` warns, and what to write in a verdict.
- [Exit codes](references/exit-codes.md): what to do for a failed command's `error.code`.
- [The envelope](references/envelope.md): to read a command's output, or print it in one line.

## Check a change

A feature file is a map, with no steps to run in order. Decide what your change needs checked, and
drive that. Run `bun verify --help` for the commands, and `bun verify <command> --help` for a
command's flags, before you guess one. When anything goes wrong, read
[When it goes wrong](references/when-it-goes-wrong.md).

1. In [Features](references/features.md), find each feature your change touches or your task names,
   and read its map.
2. Start the target your task names, or the first launch target in
   [Drive this app](#drive-this-app). `up` starts a launch target's app from your worktree. `attach`
   connects to an app that runs elsewhere, which never holds your edits. Run `bun verify doctor`.
   Expect: `data.passed: true`.
3. Take one feature at a time. Run `bun verify use --feature <feature>`, then drive each path your
   change can affect with the map's "How to drive it", and open each file in `evidence`.
4. Before the next feature, run
   `bun verify done --checked '<what you did, and what you then saw, in 1,000 characters or fewer>'`.
   Expect: `ok: true`, and no `warnings`.
5. Run `bun verify report --human`. Expect: a tick for each feature. Stop the run with `down`, or
   with `detach` for an attached app, so the run's processes free their memory before the push's git
   hook. Push, open the PR, and run `bun verify publish`. Expect: `ok: true`. Publish again after
   each later commit.

## What counts as proof

Keep these rules in every check. A verdict is your claim that you kept them.

- Drive the path a user takes. Use a query command only to read the state of what you drove, before
  and after it.
- Run `use --feature` before you drive a feature, so its commands count towards its verdict.
- Run `doctor` before you drive: a check of a stale app proves nothing.
- Cover each way in, and the success, cancel, error, empty and reload paths the change can affect.
- Check an effect beyond the page, such as a stored row, a log line or a response.
- Show the trigger and the end state together, in `--checked` and its evidence.
- Count a stub or a fake only where the real outside system would stand, never in place of the app's
  own code, storage or path under test.
- When a path can't be reached, name it in `done` with what blocks it, and drive the closest path
  that can.

## Drive this app

These hold for every feature, so keep them here and out of each map. The help marks each command
`[read]` or `[write]`, and a read-only target refuses each `[write]` command but `publish`.

<!-- repo: conventions -->

- Check a change on `local`, which is read-write. Run `bun run test:e2e:prepare`, then
  `bun verify use --target local`, then `bun verify up`, which needs Docker.
- `bun run test:e2e:prepare` builds the Rust host and the plug-ins' consumers. Follow the repo's
  `AGENTS.md` to set `PEPYS_ZIG_BIN` and `PEPYS_WASM_TOOLS_BIN` first, or the consumer build fails.
  Ingest and the API run from source. After you change the host or a consumer, run it again before
  `bun verify up --restart`, or the restart runs the old build.
- `prod` is the deployed pepys, read-only, through `/mcp` alone. Run `bun verify use --target prod`,
  then `bun verify attach`, following [prod](references/prod.md). Run no action and no `caught-up`
  there. Never publish what it shows, because the deployed store holds the owner's data and the PR
  is public.
- `bun verify up` starts the e2e deployment from your worktree: ingest, the host and the API, with
  the GitHub, telemetry and logbook plug-ins, and only seeded ledger facts. Facts and rows stay for
  the whole run, so give each check a pull request number, session or voyage that no earlier check
  used, and find it by that.
- A pull request from `send-webhook` is in the repo `Acme/Harbour`, by the GitHub user
  `github:user:4401`, and has the GitHub ID 1874433009 plus its number. Pull request #31 is
  `github:pull_request:1874433040`, with the alias `acme/harbour#31`. `send-telemetry` signs each
  export as the issuer `harbour-broker` for the subject `verify-agent`. `send-voyage` logs each
  voyage in the harbour `Port Coral`.
- The host applies a fact after ingest stores it. Run `bun verify caught-up` between the last send
  and the first read.
- `mcp call` returns `ok: true` when the tool fails too. Read `data.isError`, and the reason in
  `data.content`.
- `db query` reads a copy of the `github_pull_request` consumer's file alone: its table, its
  `offsets`, `applied_facts` and `link` tables.
- Leave `--expect-data` off every command. It fails on a mismatch and hides what the app did.
- `query` calls a query through the API's `/rpc`, the way a tool does. `mcp call` calls the same
  query as an MCP tool at `/mcp`, signed in as the run's service client.
- `use --feature` marks the end of the `host` and `s2` logs, and `stream read host` and `host-reads`
  read from that mark. Run it before the send you mean to check, or the reads miss it.
- `action stop-host` stops the host, and `caught-up` and `doctor` fail until `action start-host`
  starts it again. [host-restart-recovery](references/feature-host-restart-recovery.md) stops the
  host, so drive it last.
- `publish` uploads the evidence with a token. Check that `CLOUD_FILES_URL` and
  `CLOUD_FILES_TOKEN_REF` are set, and report a blocker when one is not. Then run
  `(CLOUD_FILES_TOKEN="$(op read "$CLOUD_FILES_TOKEN_REF")" && export CLOUD_FILES_TOKEN && bun verify publish)`.
- Declare the targets, actions, commands, doctor checks and features in the registry,
  [`create-verify-registry.ts`](../../../scripts/verify/create-verify-registry.ts). CI runs
  `bun verify lint` on each PR, through [`.github/ci.yml`](../../../.github/ci.yml).

<!-- /repo -->

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
