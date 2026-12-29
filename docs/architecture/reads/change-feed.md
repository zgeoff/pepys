# Change feed

The API serves the change log of each consumer that the deployment names as a stream over HTTP, in
the read side of [Durable Streams](https://durablestreams.com). A reader asks for a consumer's
current stream, reads it from the start to build its own copy of the consumer's rows, and then stays
connected to get each new change soon after the host commits it. The host writes each change log row
in the same transaction as the rows it describes, so the stream holds exactly the changes of the
rows that a query reads, in the same order. The API only reads the log: it keeps no state of its own
for a feed.

```mermaid
flowchart LR
  host -->|rows and change log, one transaction| file[(consumer file)]
  file -->|entries after the offset| api[API feed route]
  api -->|past changes, then live ones| reader[feed reader]
```

[Projections](../store/projections.md) covers what the host commits with each batch.
[Consumer versions](../store/consumer-versions.md) covers the swap that ends a stream. A feed sits
under `/rpc/`, so [Access](access.md#rpc-access-at-the-deployment) applies: the API checks no
credential, and the owner keeps `/rpc` private.

## Naming a feed

A deployment lists the consumers to serve in `feeds`. `/rpc` serves only declared things, and a feed
shows every column of every table of its consumer, so the owner names each one. The deployment check
refuses a name in `feeds` that no consumer has, and a query named `feeds`, because the feed routes
use that name under `/rpc/`. A deployment with no `feeds` serves none.

The API's `createApp` takes the feeds' clock and stop signal as its `feeds` dependency, and refuses
to build for a deployment with feeds when it is missing. `serveAPI` passes the system clock unless
the caller passes a `clock`.

## Streams and versions

`GET /rpc/feeds/<consumer>` answers `307` with the path of the consumer's current stream,
`/rpc/feeds/<consumer>/<version>`. The last part is the consumer version of the file the stream
reads. If the host rebuilds a deleted database, it appends a generation number to the version, such
as `.1`. Follow the redirect again when a stream closes. Replay can group the same facts into
different batches, so an old offset cannot identify a batch in the rebuilt stream.

A stream closes when its version stops being current. A read of a closed stream, or of a version
that never existed, answers `200` with no messages, the reader's own offset and
`Stream-Closed: true`. A live read of it sends a control event with `streamClosed` and ends. The
closing answer can leave out the entries of the stream's last second. A reader that sees a stream
close drops its copy, asks the consumer's path again, and reads the new stream from the start. It
acts on rows only once it reaches the new tail, because the new stream repeats every past change.

## Messages and offsets

A message is the State Protocol message that the host stored in the change log, unchanged. Its
`type` is the table, or `link`, its `key` is a JSON list as text, and its `value` is the whole row.
A reader that applies every message from the start to the tail holds exactly the rows of the
consumer file at that tail.

An offset is the `batch` of the last change log row the reader has, padded to 16 digits so that
offsets sort as text. `-1` is the start, and `now` is the tail. A response holds whole change log
rows in `batch` order, up to a cap on rows and bytes, so a long log never loads into memory at once.
The reader pages by sending the `Stream-Next-Offset` of one response as the next offset, until a
response has `Stream-Up-To-Date: true`.

| Request                                                | Answer                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| a consumer missing from `feeds`                        | `404`                                                              |
| a consumer in `feeds` with no current version          | `503`                                                              |
| a stream whose version isn't current, or never existed | `200`, no messages, the reader's own offset, `Stream-Closed: true` |
| an offset past the tail                                | `410`                                                              |
| a malformed offset, or a `live` value other than `sse` | `400`, with the accepted values in the message                     |
| `PUT`, `POST` or `DELETE` on a stream                  | `405`                                                              |

## Live reads

`live=sse` keeps the connection open, and needs an `offset`. The API sends each new change log row
as a data event followed by a control event with the new offset, and a control event with `upToDate`
when the reader reaches the tail. Each poll is a separate read of the consumer file, so a live
connection holds no read transaction between two reads. The poll interval sets how long a committed
entry takes to reach a live reader, though a query already reads the new rows. A signal from the
host would be faster, but it would add a connection between two processes that share only files
today.

On a quiet connection the API sends a control event at least once a minute, so a reader can tell a
quiet feed from a dead one. The API ends a connection after a few minutes, and the reader connects
again from its offset. A live read ends when the client goes or the server stops. Bun closes a
connection that sends no byte for a short while, so each server that serves the API lifts that limit
for requests under `/rpc/feeds/`. Keep the lift in any new way of serving the API, or a quiet feed
drops its reader each time.

The check, the keep-alive and the connection's time limit all use the injected clock, so a test
moves time and never sleeps.

## Limits

- A stream opens with no snapshot, because the host trims nothing, and a file that `pepys up` builds
  replays every fact, so its change log already holds every row. The change log grows without a
  limit, which shows as disk use on the store's volume and as slower first reads.
- A closed stream opens again when the owner rolls back to its version. A reader never notices,
  because it always starts from the consumer's path.
- When the owner restores the event log by hand, the rebuilt file can have the same version and
  different offsets. A reader that stays connected, or keeps its offset, through the restore can
  miss changes, so the owner restarts each reader.

## Tests

The route's tests read a seeded store and follow a swap with a fake clock. The feed's conformance
run, `bun run test:feed-conformance`, runs the Durable Streams conformance tests that read a JSON
stream against the route's own code, behind a fixture that makes and fills each stream. It runs as a
slow test on `main`. The in-memory store of `@pepys/testing` has no change log, so the package has
no feed stand-in: test a feed reader against the route with a store folder.
