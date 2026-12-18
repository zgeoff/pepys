# workflow-status

GitHub sends pepys a webhook when a workflow run finishes. The `github_workflow_status` table keeps
the newest push result and the newest scheduled result of each workflow on the repo's default
branch, the commit that last passed, and when the workflow began to fail.

## Sub-features

- push and scheduled rows: a workflow has one row for its push runs and one for its scheduled runs.
  Can't be driven: no action sends a scheduled run, so only the push row shows.
- result: a `success` run sets the row to `passing`. A `failure` run sets it to `failing`, keeps the
  last passing commit and records when the failing began.
- newer run wins: a run with a lower number that arrives later changes nothing.
- skipped runs: a run on another branch, and a run that concluded `cancelled`, change nothing.
- entity: the row is an entity of the kind `github:workflow_status`, and `get_entity` finds it.
- change feed: the `github_workflow_status` feed lists the row's changes, as
  [change-feed](feature-change-feed.md) describes.

## How a user reaches it

- GitHub posts the webhook to ingest's `/webhook/github`, and the owner sees nothing until a tool
  reads.
- Read the row with `get_entity` through `/rpc`, or the feed at `/rpc/feeds/github_workflow_status`.

## How to drive it

```wringer
bun verify action send-webhook --event ran --number 41 --conclusion success --at 2026-10-04T08:00:00Z
bun verify action send-webhook --event ran --number 42 --conclusion failure --at 2026-10-04T09:00:00Z
bun verify action send-webhook --event ran --number 43 --conclusion success --branch fix-tides --at 2026-10-04T09:30:00Z
bun verify action send-webhook --event ran --number 40 --conclusion failure --at 2026-10-04T07:00:00Z
bun verify caught-up
bun verify query entity --id github:workflow_status:902:push:.github/workflows/main.yml
bun verify http request --path /rpc/feeds/github_workflow_status --no-auth
```

- Every run is a push run of `Acme/Harbour`'s `.github/workflows/main.yml`, and `--number` is its
  run number. Each run is on the default branch, except the third, which `--branch` puts on
  `fix-tides`. Read the row after the first run, after the failure, and after the runs that change
  nothing, to show what each one did. The row's `last_passing_sha` and `failing_since` show the
  streak.
- The `db` driver reads only the pull request consumer's file, so read the row through
  `query entity` and the feed. Follow the `Location` of the feed's path and read it with
  `?offset=-1`: it lists the row's insert and each update.

## Gotchas

- The run's number sets which run is newer, and `--at` does not. Give each check run numbers above
  every number an earlier check of the run sent, or the row ignores them.
