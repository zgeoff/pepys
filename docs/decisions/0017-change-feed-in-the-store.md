# 0017: The change feed lives in the store and speaks Durable Streams

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

The store commits each consumer's change log in the same transaction as the batch it describes.
The API serves the feed as State Protocol messages over the read side of Durable Streams.
The protocol's conformance tests verify the API. Each consumer swap starts a new stream generation
with a snapshot.

## Why

- Committing the change log and batch together keeps the feed in sync with committed rows without
  producer IDs, epochs or duplicate checks.
- TanStack DB and the client libraries support Durable Streams (October 2026). Serving only reads
  limits the work to exposing changes in the store.

## Rejected alternatives

| Option                              | Why not                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Use the Durable Streams Rust server | The server ships only as a standalone binary (October 2026). We would run a second log with its own write-ahead log and disk storage. |
| Use change streams in s2-lite       | We would split each write between the store and the log.                                                                              |
| Serve Durable Streams from s2-lite  | s2-lite supports only the S2 API (October 2026).                                                                                      |
