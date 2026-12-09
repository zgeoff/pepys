# pull-request-delivery

GitHub sends pepys a webhook for each pull request event and release. A tool then asks when a merged
pull request shipped: its merge time, the first release after the merge, and that release's deploy
to an environment.

## Sub-features

- webhook: ingest takes a signed GitHub delivery, and the host stores the pull request in the
  `github_pull_request` table, with its state, merge flag and merge time.
- delivery query: `github_pull_request_delivery` gives each pull request's merge time, its release
  with the tag and time, and its deploy.
- later facts win: a webhook that arrives late, with an older time, leaves the stored row at the
  newer state.
- review: a review webhook is stored as a fact. The e2e deployment has no consumer of reviews, so no
  read shows it.
- deploy: a `deployment_status` or a push webhook gives the release a deploy. Can't be driven: no
  action sends a deploy or a push, so `deploy` stays empty.
- recovery and resync pulls: ingest reads missed events from the GitHub API on a timer. Can't be
  driven: the local run has no GitHub API to pull from.
- signature refusal: ingest refuses a delivery with a bad signature. Can't be driven: every action
  signs its delivery, and the `http` driver reaches only the API.

## How a user reaches it

- GitHub posts the webhook to ingest's `/webhook/github`, and the owner sees nothing until a tool
  reads.
- A tool or an agent calls `github_pull_request_delivery` through the API's `/rpc`, or as an MCP
  tool at `/mcp`.

## How to drive it

```wringer
bun verify action send-webhook --event opened --number 31 --title 'Light the breakwater' --at 2026-10-02T08:00:00Z
bun verify action send-webhook --event reviewed --number 31 --at 2026-10-02T09:30:00Z
bun verify action send-webhook --event merged --number 31 --title 'Light the breakwater' --at 2026-10-02T11:00:00Z
bun verify action send-webhook --event released --tag v2.1.0 --at 2026-10-03T08:00:00Z
bun verify caught-up
bun verify query delivery --pull-request github:pull_request:1874433040 --environment production
bun verify db query "select number, state, is_merged, merged_at from github_pull_request where number = 31"
```

- Send the events in the order GitHub would, each with its own `--at`. Read the delivery and the row
  before the merge, after the merge, and again after the release, to show what each one changed.
- To see a later fact win, send `--event opened` again for the same number with a new `--at`, before
  the merge's. The delivery's ID comes from the event and its `--at`, so a send with the same `--at`
  is the same delivery, and ingest stores it once.
- To read the delivery as an agent does, see [mcp-queries](feature-mcp-queries.md).

## Gotchas

- The delivery takes the repo's earliest release that is no older than the merge, and every check
  sends to the same repo. Give the merge and the release `--at` times later than every release an
  earlier check of the run sent, or an older release can be the one the delivery shows.
- A time can come back with milliseconds, such as `2026-10-02T11:00:00.000Z`. Compare times as
  instants.
