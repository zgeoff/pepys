# Change feed

- **Partly built.** Each consumer file holds its change log. The API still needs to serve the log
  over Durable Streams. The host still needs to track generations, trim the log and signal live
  readers.

Clients read the change feed to learn which rows changed. The host writes each change log entry in
the consumer file in the same transaction as the batch it describes. The API serves each change log
over the read side of the Durable Streams protocol. A dashboard can keep a live local copy of a
table through TanStack DB, and an agent can tail changes over HTTP. Start a new stream generation
on each swap or restore because replay can group facts into different batches.

```mermaid
flowchart LR
    Commit[Host commits a batch] --> Log[Consumer change log] --> API[Durable Streams read API] --> Client
```

## The change log

- Write one change log row in the same transaction as each batch that changes rows or links.
- Omit producer IDs, epochs and duplicate checks between the store and feed because the writes share a transaction.
- Number log rows from 1 across all streams in each consumer file.
- Store changes as State Protocol messages with a type, key and operation.
- Include the new value on insert, both values on update and the old value on row delete.
- Log inserts for new keys and updates for existing keys whose values change.

## Serving the protocol

Start with the [host's batch writer](../../../crates/host/src/batch.rs) and the
[API's change log reader](../../../packages/api/src/store-reader/read-change-operations.ts) to build
the Durable Streams read API.

```ts
// Change feed API
type StreamGeneration = { consumer: string; generation: number };
type FeedResponse = {
  messages: StateProtocolMessage[];
  nextOffset: string;
  upToDate: boolean;
  closed: boolean;
};
```

- Serve catch-up reads from the first retained snapshot at `-1` or from the tail at `now`.
  Support long polling and SSE.
- Serve only reads in production.
- Wake live readers over a local socket after each commit.
- Check the token before each live batch. On expiry or revocation, close the stream.
- Mount `PUT` and `POST` in the test app and pass the Durable Streams server read conformance tests.
  See the [conformance spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/durable-streams-conformance/README.md).

## Generations

Keep the generation number separate from the
[consumer version](../../architecture/store/consumer-versions.md) because a restore keeps the version.

- Open the first generation on publication. Increment its number on every swap, rollback or restore.
- Write snapshot-start, one insert per row from the same committed state and snapshot-end.
- After snapshot-end, make the new generation current and close the old stream.
- On the first read or when the stream closes, have the client ask the API for the current
  generation and read it from the start.

## Retention

- Trim change log rows older than the latest snapshot.
- If the reader requests an offset that the host trimmed, return the protocol's gone response.
  The reader restarts at `-1`.
