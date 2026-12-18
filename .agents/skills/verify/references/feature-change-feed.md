# change-feed

The API serves the change log of a consumer that the deployment names, here `ledger_account`,
`logbook_voyage` and `github_workflow_status`, as a stream at `/rpc/feeds/<consumer>`. A program
reads it from the start to build its own copy of the consumer's rows, and then stays connected to
get each new change.

## Sub-features

- current stream: the consumer's path answers with a redirect to the stream of its current version.
- catch-up read: a read from offset `-1` lists every message the host stored, and says when it
  reached the tail.
- resume and tail: a read from a given offset lists only later messages, and `offset=now` lists none
  and gives the tail.
- live read: a read with `live=sse` stays open and sends each new message and a control event after
  it.
- closed stream: a read of a version that isn't current lists nothing and says the stream closed.
  Drive the answer with a version that isn't current, as the second command does. The close of a
  live read at a swap can't be driven: the local run never swaps a consumer's version.
- refusals: a consumer the deployment doesn't name, a malformed offset and `PUT` get an error.

## How a user reaches it

- Send a request to `/rpc/feeds/<consumer>` on the API, as a program that follows the feed does.

## How to drive it

```wringer
bun verify http request --path /rpc/feeds/ledger_account --no-auth
bun verify http request --path '/rpc/feeds/ledger_account/none?offset=-1' --no-auth
bun verify http request --path '/rpc/feeds/ledger_account/none?offset=bad' --no-auth
bun verify http request --path /rpc/feeds/github_pull_request --no-auth
```

- The consumer's path redirects before it reads the offset, so give a refusal a version in the path.
- Follow the `Location` of the first request, then read it with `?offset=-1`, `?offset=now` and an
  offset from a response's `Stream-Next-Offset`.
- The ledger's facts are seeded, so its stream holds them from the start of the run. For a live
  read, follow `logbook_voyage`: open `?offset=now&live=sse`, then run
  `send-voyage --voyage v-48 --title 'Sounding the south channel' --cites 47 --at 2026-10-05T08:00:00Z`
  and `caught-up`, and the new voyage arrives as a data event.
- Leave a live read open past 30 seconds to see a control event each 15 seconds.

## Gotchas

- `/rpc` takes no credential, so send no session: `--no-auth`.
- The stream's version is a hash that changes with the consumer's build. Read it from the `Location`
  of the consumer's path, and never write it down.
