# Change feed

- **Partly built.** Each consumer file holds its change log. The API still needs to serve the log
  over Durable Streams. The host still needs to track generations, trim the log and signal live
  readers.

Clients read the change feed to learn which rows changed. The host writes each change log entry
in the consumer file in the same transaction as the batch it describes. The API serves each
change log over the read side of the Durable Streams protocol. A dashboard can keep a live local
copy of a table through TanStack DB, and an agent can tail "waiting on me" over plain HTTP. The
host rebuilds every row exactly during replay. The change log can differ from the live run's log
because replay can group facts into different batches. Start a new stream generation each time
the host rebuilds a file with `pepys up` or a restore so readers never read two histories of one
file.

## The change log

The host writes one row to the consumer file's change log table for each batch that changes rows
or links. The host numbers these entries from 1 across all the consumer's streams and stores the
batch's changes as State Protocol messages. Each message holds a type, a key and an operation
(insert, update or delete). Include the new value for inserts and updates and the old value for
updates and row deletes.

Write the change log row in the batch's own transaction so the entry and the writes it describes
exist together. Omit producer IDs, epochs and duplicate checks between the store and the feed
because both writes share a transaction.

The host logs an insert for a new key and an update when an existing key's value changes. Clients
of pepys never see an insert on an existing key or an update on a missing key. Both cases are
undefined in the State Protocol.

## Serving the protocol

Start with the
[host's batch writer](../../../crates/host/src/batch.rs) and the
[API's change log reader](../../../packages/api/src/store-reader/read-change-operations.ts) to
build the Durable Streams read API.
Implement catch-up reads from an offset (`-1` for the start and `now` for the tail), long polling
and server-sent events. Return the next offset and whether the reader has reached the tail in each
response. When a stream is closed, mark it as closed in each response. Omit stream creation,
append and producer headers from the production API because clients only read.

Require the API to pass the Durable Streams repository's server read conformance tests to check
compatibility with TypeScript clients and TanStack DB. Mount the write path only in the
conformance test app because each read test creates and fills its own stream with PUT and POST.
In the
[conformance spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/durable-streams-conformance/README.md)
the read tests ran against a minimal server built this way.

Live readers wait for the host to signal them over a local socket after each commit.

## Generations

`pepys up` swaps a consumer's whole file, change log included. The host increments the consumer's
stream generation number at each swap, including a rollback, and at each restore. Keep a separate
generation number because a restore keeps the
[consumer version](../../architecture/store/consumer-versions.md). Start each newly built file's
change log with a snapshot. Write a snapshot-start message, log every row as an insert and write a
snapshot-end message. Close the old generation's stream. New readers and readers that see the close
ask the API for the current generation and read it from the start. A full snapshot costs little
because the tables are small. Readers never need a diff across versions.

## Retention

The host trims change log rows older than the latest snapshot. A reader that falls behind the
trimmed range gets the protocol's gone response and restarts from the snapshot.
