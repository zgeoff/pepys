# Change feed

- **Decision records:** [0017](../../decisions/0017-change-feed-in-the-store.md),
  [0024](../../decisions/0024-v1-scope.md)

A program that reacts to the owner's data has to query pepys again and again to see what changed.
The API serves each consumer's change log as a stream over HTTP. A program reads the log from the
start to build its own copy of the rows, then gets each new change within 2 seconds. The host writes
the change log already, in the same transaction as the rows it describes. This design adds the part
that serves it.

## Shape

```mermaid
flowchart LR
  host -->|rows and change log, one transaction| file[(consumer file)]
  file -->|entries after the offset| api[API feed route]
  api -->|past changes, then live ones| reader[feed reader]
```

## Contracts

A reader asks for the consumer's current stream, then reads it from the start:

```http
GET /rpc/feeds/github_release
→ 307
  Location: /rpc/feeds/github_release/3f9c1a

GET /rpc/feeds/github_release/3f9c1a?offset=-1
→ 200
  Content-Type: application/json
  Stream-Next-Offset: 0000000000000412
  Stream-Up-To-Date: true

[
  {
    "type": "github_release",
    "key": "[\"github:release:88\"]",
    "value": { "id": "github:release:88", "tag": "v1.4.0" },
    "headers": { "operation": "insert" }
  }
]
```

Then it stays connected from the offset it reached:

```http
GET /rpc/feeds/github_release/3f9c1a?offset=0000000000000412&live=sse
→ 200
  Content-Type: text/event-stream

event: data
data: [{"type":"github_release","key":"[\"github:release:89\"]", …}]

event: control
data: {"streamNextOffset":"0000000000000413","upToDate":true}
```

When `pepys up` makes another version current, the stream ends, and the reader starts again:

```http
event: control
data: {"streamNextOffset":"0000000000000413","streamClosed":true}

GET /rpc/feeds/github_release
→ 307
  Location: /rpc/feeds/github_release/b27e04
```

```ts
// kit module
interface Deployment {
  // …existing fields

  // the consumers whose change log the API serves; none when left out
  readonly feeds?: readonly string[];
}

interface CheckedDeployment {
  // …existing fields
  readonly feeds: readonly string[];
}

type DeploymentFailure =
  // …existing members
  { kind: 'unknown-feed'; consumer: string };
```

- The last part of a stream's path is the consumer version of the file it reads.
- An offset is the `batch` of the last change log entry the reader has, padded to 16 digits. `-1`
  means the start, and `now` means the tail, which is the newest entry.
- A message is the State Protocol message that the host stored, unchanged. Its `type` is the table,
  or `link`. Its `key` is a JSON list as text, and its `value` is the whole row.

## Constraints

What a reader can rely on:

- A reader that applies every message from `-1` to the tail holds exactly the rows of the consumer
  file at that tail.
- A response holds whole change log entries, in `batch` order.
- A quiet live read sends a keep-alive at least once a minute, so a reader can tell a quiet feed
  from a dead one.
- A live reader gets an entry within 2 seconds of the host's commit.
- A stream closes when its version stops being current. The closing response may leave out the
  entries of the stream's last second.
- A reader that sees its stream close drops its copy, goes back to the consumer's path, and reads
  the new stream from `-1`. It acts on the rows only once it has reached the new tail, because the
  new stream repeats every past change.

What the API answers:

| Request                                                | Answer                                                                |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| a consumer that `feeds` doesn't name                   | `404`                                                                 |
| a named consumer with no current version               | `503`                                                                 |
| a stream whose version isn't current, or never existed | `200`, no messages, the reader's own offset and `Stream-Closed: true` |
| an offset past the tail                                | `410`                                                                 |
| a malformed offset, or a `live` value other than `sse` | `400`, and the message names what it takes                            |
| `PUT`, `POST` or `DELETE` on a stream                  | `405`                                                                 |

How it runs:

- A feed sits under `/rpc/`, so a deployment that keeps `/rpc` private keeps its feeds private too.
  The API sends no cross-origin header on a feed, because a web page that the owner opens must not
  read it.
- The deployment check refuses a name in `feeds` that no consumer has, and a query named `feeds`.
- An open live read holds no read transaction on the consumer file between its reads.
- The published `@durable-streams/client` reads a feed from `-1` and then live over SSE. The tests
  of the Durable Streams conformance suite for JSON catch-up reads, offsets and SSE pass against the
  production route's own code. They run as a slow test on `main`.

## Decisions

- **The feed is in v1.** A program that acts on a change can't rely on querying on demand.
  [0024](../../decisions/0024-v1-scope.md)
- **The feed speaks Durable Streams, over the change log in the store.**
  [0017](../../decisions/0017-change-feed-in-the-store.md)

## Designer's calls and assumptions

- **A stream opens with a snapshot only once the host trims the change log.** A snapshot is every
  row as an insert, at the start of a stream. The host trims nothing today, and a file that
  `pepys up` builds replays every fact, so its change log already holds every row.
  [0017](../../decisions/0017-change-feed-in-the-store.md) says the same.
- **The API checks the file for new entries once a second.** The other option is a signal from the
  host over a local socket, which would be faster and adds a connection between two processes that
  share only files today.
- **A deployment names its feeds.** `/rpc` serves only declared queries, and a feed shows every
  column of every table in its consumer.
- **Assumes the API sees a real `pepys up` on its next read.** The store reader's tests cover a swap
  made by moving the link by hand. Before building the route, the builder runs `pepys up` while the
  host holds the file open, and checks that the API's next read opens the new one. When it doesn't,
  the builder fixes the store reader first.

## Accepted risks

- **A closed stream opens again when the owner rolls back to its version.** A reader never notices,
  because it always starts from the consumer's path.
- **A reader can miss changes when the owner restores the event log.** The rebuilt file can have the
  same version and different offsets. It reaches a reader that stays connected, or keeps its offset,
  through the restore. The owner runs a restore by hand, and puts each reader right by restarting
  it.
- **The change log grows without a limit.** It reaches the owner as disk use on the store's volume
  and slower first reads. Trimming puts it right.

## Builder decides

- How many entries one response holds.
- When the API ends a live read so that the reader reconnects.
- The caching headers, and which conformance tests fall under the three groups above. An earlier
  [spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/durable-streams-conformance/README.md)
  ran the read tests.
- The names of internal modules, and the wording of each error.

## Out of scope

- Trimming the change log, and the snapshot that a trimmed stream opens with.
- A generation number that tells a restored file from the one it replaces.
- A wake-up from the host, and long-poll reads.
- A feed on the public route, or one that checks who reads it.
  [0027](../../decisions/0027-rpc-stays-off-the-public-route.md) keeps `/rpc` private.
