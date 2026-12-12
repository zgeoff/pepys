# Source sync

Ingest uses the same batch writer for HTTP deliveries and for pulls that read a source. The log can
hold part of a batch when a write fails. Ingest waits for batch confirmation before saving a pull's
changed cursor, so a restart can repeat work without skipping facts. When deliveries leave the
current state of an entity in doubt, ingest can mark it for resync.

```mermaid
flowchart LR
    Push[HTTP delivery] --> Writer[Batch writer]
    Pull[Source pull] --> Writer
    Writer --> Facts[Fact streams]
    Writer -->|Changed cursor after pull facts land| Cursors[Cursor stream]
    Push -->|Stored or cached body raises doubt| Marks[Resync marks]
    Marks -->|Snapshot for resync| Pull
```

A pull path can use its cursor to resume reading the source. When ingest marks an entity for the
source to read again, it includes the locator it tracked when setting the mark, if present.

See the [fact log](./fact-log.md) for how ingest settles a lost append acknowledgment, and
[access](../reads/access.md) for how ingest proves a sender.

## The batch writer

Check each fact's stream and in-memory envelope before the first append. A fact can block the batch
if it names a stream outside the source's declared families, has an invalid envelope, carries a
blob, or exceeds the log's append limit. A push can fail before it reaches the writer, and ingest
can accept a delivery as ignored without writing facts.

Ingest holds one turn per stream for all of a batch's appends on that stream. Streams write
independently, and ingest waits for them all before reporting an outcome. Earlier appends can
survive a failure, so keep fact IDs stable across retries. The fact consumer's store uses the ID to
skip a fact it has already applied. When the writer exhausts its attempts to confirm storage,
ingest returns `503` to ask for the same delivery again. A refusal takes precedence and yields
`500`.

## Pull cursors

Within an ingest instance, timed and direct pulls take turns per source. Ingest refuses a missing
pull path or a run that stops while waiting for its turn. Pushes can still write during a pull
through the shared batch writer.

Give each source and pull path its own position because paths can share streams and a path can write
to several streams. Ingest saves a changed cursor as an `ingest.cursor.saved` record in
`facts.cursors` after it confirms the whole batch, even an empty one. A failed fact write leaves the
cursor unwritten. If ingest cannot confirm the cursor write, the timer keeps its previous position
and can repeat work whose facts landed.

On restart, the timer uses its path's latest saved cursor, if any. When a pull reports that its
cursor expired, the timer starts its next run without a cursor. The reset stays in memory, so a
restart can encounter the expired cursor again.

GitHub's recovery pull reads failed webhook deliveries from GitHub's delivery log. It uses the same
canonical body to derive the fact ID as the webhook path, so a lost HTTP response can lead to a
repeat of the same fact. On success, its cursor tracks the highest delivery ID seen, including
deliveries that produce no fact.

## Resync marks

Ingest checks access before looking up the raw body's digest in the route's short-lived cache.
Where the route requires sender proof, the cache also keys by proven sender. Ingest remembers a body
after its batch succeeds, so a cache hit can return the same success without appending and an
unconfirmed write can be retried.

For a source with a resync pull, ingest tracks each entity's last delivery from a confirmed batch.
Ingest marks the entity when a different body from a newly confirmed batch has the same
`at` value as the last delivery, or when a cached body differs from the last delivery's body. An old
draft arriving after a publish can be a replay or a return to draft, so the GitHub pull can read the
marked release or pull request through the API. Ingest can evict old marks and last-body entries,
and a restart loses both.

Once ingest confirms the resync pull's batch and any changed cursor, clear only the marks in its
snapshot. When clearing the snapshot, leave renewed marks in place. Pulled facts do not set marks.
GitHub skips objects whose lookups return `404`, so a successful pull can clear a mark without
writing a fact. An object lookup that returns `404` cannot establish deletion. A run that stops
on an API failure clears no marks.

Ingest appends the observations the GitHub resync pull returns. For the pull request and release
rows, a later observation can win a tie in source time. Hash the mark's delivery digest into the
observation ID so the host can apply the same API state again after a different body with the same
source time lands.
