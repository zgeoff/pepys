# Fact log

Ingest appends the owner's facts to streams in s2-lite so consumers can replay them. Use the fact ID
to identify a fact and the offset to find where the log stored a copy. Ingest guards each append
with the stream's tail, so a retry and a late original attempt cannot both write at that offset.

A stream is an ordered sequence of records, normally for one fact family. A fact family is a group
of facts a source declares together. An offset is a zero-based sequence number within that stream.
The tail is the next offset an append can take. A run is the ordered group of facts sent in one
append.

See [Source sync](source-sync.md) for how pushes and pulls write to the log and when pull cursors
advance.

## Fact IDs

Keep the ID stable when the same source fact is delivered again, and give distinct facts distinct
IDs. For an event fact ID, combine the source and its event identifier. Both survive redelivery.
Ingest compares IDs to check whether an append succeeded. Changing an ID on retry can make a stored
run look like another writer's records. Reusing an ID for a different fact can make ingest accept
the wrong record.

The log accepts the same ID at different offsets, so a repeat delivery can leave another copy. The
host uses the ID to avoid applying a fact again in the same consumer store. See
[Projections](../store/projections.md) for how the host records which facts it has applied.

## Streams and guarded appends

Ingest configures its streams with infinite retention so consumers can replay retained facts. Keep
offsets paired with the stream they came from. Use offsets to order appends within a stream
regardless of the timestamps the source put in the facts.

Keep the tail check inside the append, including on the first attempt. Another writer can append
after you read the tail. When the log acknowledges an append, it reports the first offset and count
of the whole run stored at consecutive offsets.

Ingest checks the delivery's stream assignments and in-memory envelopes before it groups facts into
runs that fit the log's record and byte limits. The log adapter checks the envelopes as they will be
stored, because serialization can change what the reader gets. Keep the atomic boundary at one run.
The log refuses an invalid run in full. A delivery can span several runs or streams, so a failure
can leave earlier writes in place.

## Lost acknowledgments

If an append's outcome is unknown, ingest checks the full ordered ID sequence at the intended
offsets. Ingest keeps the same guarded tail while the first attempt can still succeed.

If ingest cannot confirm storage before it runs out of attempts, it returns `not-stored`. For a
push, the sender can repeat the delivery, which can append duplicate facts.
If the log permanently refuses any part of a push, ingest returns HTTP 500 instead.
