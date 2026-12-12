# Fact log

Ingest appends the owner's facts to streams in s2-lite so consumers can replay them. A fact ID
identifies the fact, while an offset identifies where a copy of it was stored. Ingest guards each
append with the stream's tail, so a retry and a late original attempt cannot both write at that
offset. If ingest loses the acknowledgment, it checks the IDs at the intended offsets before
it can move the run to a different tail.

```mermaid
flowchart TD
    append["Append at the expected tail"] -->|Acknowledged| stored["Run stored"]
    append -->|Outcome unknown| read["Read the intended offsets"]
    append -->|Tail mismatch with an unresolved attempt| read
    append -->|Tail mismatch with no unresolved attempt| refresh["Read the current tail"]
    read -->|Full ID sequence matches| stored
    read -->|Empty read or exception| append
    read -->|Nonempty ID sequence differs| refresh
    refresh --> append
```

A stream is an ordered sequence of records, normally for one fact family, the group of facts a
source declares together. An offset is a zero-based sequence number within that stream. The tail is
the next offset an append can take. A run is the ordered group of facts sent in one append.

[Source sync](source-sync.md) explains how pushes and pulls use this write path and when pull
cursors advance.

## Fact IDs

Keep the ID stable when the same source fact is delivered again, and give distinct facts distinct
IDs. For example, an event fact ID combines the source and its event identifier, which both
survive redelivery. Ingest compares IDs to settle the outcome, so changing an ID on retry can
make a stored run look like another writer's records. Reusing an ID for a different fact can make
ingest accept the wrong record.

The log accepts the same ID at different offsets, so a repeat delivery can leave another copy.
The host uses the ID to avoid applying a fact again in the same consumer store.
[Projections](../store/projections.md) explains how the host records that progress.

## Streams and guarded appends

Ingest configures its streams with infinite retention so consumers can replay retained facts. Keep
offsets paired with the stream they came from. Offsets order appends within a stream regardless of
the timestamps the source put in the facts.

Keep the tail check inside the append, including on the first attempt. A read of the tail alone
cannot reserve it against another writer. When the log acknowledges an append, it reports the first
offset and count of the whole run stored at consecutive offsets.

Ingest checks the delivery's stream assignments and in-memory envelopes before planning runs
against the log's record and byte limits. The log adapter checks the envelopes as they will be
stored, because serialization can change what the reader gets. Keep the atomic boundary at one run.
The log refuses an invalid run in full. A delivery can span several runs or streams, so a failure can
leave earlier writes in place.

## Lost acknowledgments

Let ingest own append retries. After an unknown outcome, the append may still land, so keep the
expected tail if the settlement read is empty or throws. If the original attempt lands before the
retry, the log refuses the retry with a tail mismatch and ingest checks the original offsets again.

Compare the full ordered ID sequence starting at the expected tail, continuing across short
reads until you have the run or reach the end. A matching prefix is insufficient. Another writer
can store the first fact by itself, which blocks the original append and leaves the remaining
facts unwritten. If a nonempty ID sequence differs from the run's IDs, ingest can safely read a
fresh tail and try the entire run there.

Ingest stops retrying after a permanent append refusal, such as an unknown stream or a permission
error. If ingest uses up its attempts without settling a write, `not-stored` means ingest could not
confirm it. For a push, the retry response asks the sender to repeat the same delivery, which can
append copies of facts already stored.
