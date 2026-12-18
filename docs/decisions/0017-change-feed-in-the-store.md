# 0017: The change feed lives in the store and speaks Durable Streams

- Date: 2026-10-22
- Updated: 2026-12-18
- Decided by: the owner
- Status: decided

## Decision

The store commits each consumer's batch and the corresponding change log in the same transaction.
The API serves the feed as State Protocol messages over the
[read side of Durable Streams](https://durablestreams.com/building-a-server). Verify the API with
the protocol's conformance tests. Each consumer swap starts a new stream, which opens with a
snapshot once the host trims the change log.

## Why

- The store commits the change log and batch together, so the feed stays in sync with committed rows
  without producer IDs, epochs or duplicate checks.
- TanStack DB and the client libraries support Durable Streams (October 2026). We serve only reads,
  so exposing changes in the store is enough.

## Rejected alternatives

| Option                              | Why not                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Use the Durable Streams Rust server | The server ships only as a standalone binary (October 2026). We would run a second log with its own write-ahead log and disk storage. |
| Use change streams in s2-lite       | We would split each write between the store and the log.                                                                              |
| Serve Durable Streams from s2-lite  | s2-lite supports only the S2 API (October 2026).                                                                                      |
