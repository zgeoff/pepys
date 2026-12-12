# Fact log

Ingest appends the owner's facts to streams in s2-lite so consumers can replay them. Use the fact ID
to identify a fact and the offset to find where the log stored a copy. Ingest guards each append
with the stream's tail, so a retry and a late original attempt cannot both write at that offset. If
ingest loses the acknowledgment, it checks the IDs at the intended offsets before moving the run to
a different tail.

```mermaid
flowchart TD
    append["Append at the expected tail"] -->|Acknowledged| stored["Run stored"]
    append -->|Outcome unknown| read["Read the intended offsets"]
    append -->|Tail mismatch with an unresolved attempt| read
    append -->|Tail mismatch with no unresolved attempt| refresh["Read the current tail"]
    read -->|Full ID sequence matches| stored
    read -->|No records or read throws| append
    read -->|Unknown stream| refused["Stop retrying"]
    read -->|Records found without a full match| refresh
    refresh --> append
```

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

Keep append retries in ingest. If the append outcome is unknown and the read returns no records or
throws, keep the expected tail because the original append can still succeed. Stop retrying if the
read reports an unknown stream. If the original append succeeds before the retry, ingest gets a tail
mismatch and checks the original offsets.

Compare the full ordered ID sequence starting at the expected tail. Keep reading after a short read
until you have enough IDs to compare the whole run or reach the end of the stream. If you find
records without a full match, read a fresh tail and retry the whole run. Even a matching prefix at
the stream's end blocks the original append.

Ingest stops retrying after a permanent append refusal, such as an unknown stream or a permission
error. If ingest runs out of attempts before it can confirm the write, it returns `not-stored`. For
a push, the retry response asks the sender to repeat the same delivery, which can append copies of
facts already stored.
