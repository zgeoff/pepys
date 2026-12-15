# Source sync

Ingest uses the same batch writer for HTTP deliveries and source pulls. When a write fails, part of
the batch can remain in the log. Ingest waits for batch confirmation before saving a pull's changed
cursor, so a restart can repeat work without skipping facts. Ingest can mark an entity for resync
when deliveries leave its current state unclear.

```mermaid
flowchart LR
    Push[HTTP delivery] --> Writer[Batch writer]
    Pull[Source pull] --> Writer
    Writer --> Facts[Fact streams]
    Writer -->|Changed cursor after pull facts land| Cursors[Cursor stream]
    Push -->|Stored or cached body raises doubt| Marks[Resync marks]
    Marks -->|Snapshot for resync| Pull
```

A pull can resume reading the source from its path's cursor. When ingest marks an entity for the
source to read again, it includes the locator it has on record when it sets the mark, if available.

See the [fact log](./fact-log.md) for how ingest settles a lost append acknowledgment, and
[access](../reads/access.md) for how ingest proves a sender.

## The batch writer

Check each fact's stream and in-memory envelope before the first append. Reject the batch if any
fact is for a stream outside the source's declared families, has an invalid envelope, carries a
blob, or exceeds the log's append limit. A push can fail before it reaches the writer, and ingest
can accept a delivery as ignored without writing facts.

Ingest appends all of a batch's facts for a stream in one turn. Ingest writes to each stream
independently and waits for all writes before reporting the outcome. Keep fact IDs stable across
retries because earlier appends can survive a failure. The fact consumer's store uses the ID to skip
a fact it has already applied. When the writer exhausts its attempts to confirm storage, ingest
returns `503` to ask for the same delivery again. If the writer refuses the batch, ingest returns
`500` even if a write remains unconfirmed.

## Pull cursors

Within an ingest instance, timed and direct pulls take turns per source. Ingest refuses a run if the
pull path is missing or the run stops while waiting for its turn. Pushes can still write during a
pull through the shared batch writer.

Give each source and pull path its own position because paths can share streams and a path can write
to several streams. Ingest saves a changed cursor as an `ingest.cursor.saved` record in
`facts.cursors` after it confirms the whole batch, even an empty one. If a fact write fails, ingest
leaves the cursor unwritten. If ingest cannot confirm the cursor write, the timer keeps its previous
position and can repeat work whose facts landed.

On restart, the timer uses its path's latest saved cursor, if any. When a pull reports that its
cursor expired, the timer starts its next run without a cursor. The reset stays in memory, so a
restart can encounter the expired cursor again.

GitHub's recovery pull reads failed webhook deliveries from GitHub's delivery log. If the HTTP
response is lost, the recovery pull can repeat the same fact because both paths derive its ID from
the same canonical body. On success, its cursor tracks the highest delivery ID seen, including
deliveries that produce no fact.

## Resync marks

Ingest checks access before looking up the raw body's digest in the route's short-lived cache. On
routes that require sender proof, ingest includes the proven sender in the cache key. Cache a body
only after its batch succeeds. On a cache hit, ingest can return the same success without appending.
The sender can retry a delivery whose write ingest could not confirm.

For a source with a resync pull, ingest tracks each entity's last delivery from a confirmed batch.
Ingest marks the entity when a different body from a newly confirmed batch has the same `at` value
as the last delivery, or when a cached body differs from the last delivery's body. An old draft
arriving after a publish can be a replay or a return to draft, so the GitHub pull can read the
marked release or pull request through the API. Ingest can evict old marks and entries for the last
delivery body. On restart, ingest loses both.

Once ingest confirms the resync pull's batch and any changed cursor, clear only the marks in the
pull's snapshot. Leave renewed marks in place. Pulled facts do not set marks. GitHub skips objects
whose lookups return `404`, so a successful pull can clear a mark without writing a fact. Never
infer deletion from a `404` on lookup. If a run stops on an API failure, leave all marks in place.

Ingest appends the observations the GitHub resync pull returns. When observations tie in source
time, the host can use the later one for a pull request or release row. Hash the mark's delivery
digest into the observation ID so the host can apply the same API state again after a different body
with the same source time lands.
