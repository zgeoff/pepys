# host-restart-recovery

The host applies the facts on each stream, and saves the offset of the last fact it applied in the
same transaction as the rows that fact changed. Ingest keeps storing facts while the host is down.
When the host starts again, it reads on from its saved offset, so each fact is applied once and none
is lost.

## Sub-features

- clean stop: `SIGTERM` stops the host once it has applied what it read. Ingest and the API keep
  running.
- resume: on start, the host reads each stream from the fact after its saved offset, and applies the
  facts that arrived while it was down.
- applied once: the host reads on from the fact after its saved offset, so no fact is read twice and
  none is skipped. Can't be shown directly: the consumer upserts each row, so a fact applied twice
  leaves the same row, and `applied_facts` keys each fact by a hash that no command prints.
  `host-reads` shows where the host started reading.
- kept version: a start with the same consumers keeps each consumer's current version, its file and
  its saved offset. The host log says `no swap, the version is current` for each consumer.
- version swap: a start with a changed consumer builds the new version from the start of the fact
  log, then makes it current. Not driven here: it needs a consumer change and
  `bun run consumers:build` while the host is stopped.
- crash: a host killed mid-write. Can't be driven: `stop-host` sends only `SIGTERM`.

## How a user reaches it

- The deployment restarts the host, such as on a deploy or a crash, and the owner sees that every
  query still answers with every fact.

## How to drive it

```wringer
bun verify action send-webhook --event opened --number 200 --title Buoy --count 40 --at 2026-10-06T08:00:00Z
bun verify action stop-host
bun verify action send-webhook --event opened --number 240 --title Buoy --count 20 --at 2026-10-06T08:00:00Z
bun verify use --feature host-restart-recovery
bun verify action start-host
bun verify caught-up
bun verify host-reads --stream facts.github.pull_request
bun verify db query "select number, id from github_pull_request where number between 200 and 259 order by number"
```

- `send-webhook --count` is a quantity, not a check: it sends that many pull requests, numbered up
  from `--number`. Pick numbers no earlier check used.
- `stop-host` and `start-host` each report the pull request consumer's saved offset, and the
  stream's tail, the offset the next fact will get. Offsets count from 0. Compare the two reports to
  see what arrived while the host was down.
- Run `use --feature` again after `stop-host`, so `host-reads` and `stream read host` show only the
  restart. Run `caught-up` before `stop-host` too, so the host has applied the first sends when it
  stops.
- `bun verify stream read host` shows the host's log of the restart, with the line for each consumer
  it kept.
- `db query` reads a copy of the store, so it answers while the host is down. Before `start-host`,
  read the rows of the numbers you sent during the stop, and see no rows. After it, find each pull
  request you sent, before and during the stop.

## Gotchas

- While the host is stopped, `caught-up` and `doctor` fail. When a step fails then, run
  `bun verify action start-host`, and start again from the top.
- The stream holds the pull request facts of every check of the run, so the saved offset counts them
  all. Find your own pull requests by number.
