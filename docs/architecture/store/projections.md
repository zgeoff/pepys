# Projections

The host turns facts from the log into rows and links that the owner can query. A fact consumer
returns changes for one fact at a time. A scope consumer returns the complete set of rows and links
for one entity. In either mode, the host commits the batch's effects and its progress together so
it can resume from the store after a failure.

```mermaid
flowchart LR
    Batch["Batch from one fact stream"]
    Batch --> Fact["Fact consumer: changes per fact"]
    Batch --> Scope["Scope consumer: full result per entity"]
    Fact --> Commit["Host: one commit in the consumer store"]
    Scope --> Commit
```

A projection is the state a consumer builds from facts. A scope is the entity ID whose facts a
scope consumer uses to rebuild that entity's part of the projection. The host records a stream
offset so it knows which record to read next.

See the [fact log](../facts/fact-log.md) for fact identity and offsets,
[consumer versions](./consumer-versions.md) for how the host rebuilds and publishes a store, and
[entities and links](../reads/entities-and-links.md) for how queries combine projections.

## Fact changes

The host applies a fact consumer's operations in the order returned. A consumer can read rows
by key from the tables it declares for reads, so a later fact in the batch can see an earlier
fact's writes. The host reads the stream in sequence order. If an older source update can arrive
late, guard against it in the consumer. The pull request consumer checks the stored update time
before replacing a row.

The host records text fact IDs in the consumer's store and skips repeats of those IDs, even if
the repeat arrives at a new offset. Return a complete row for an upsert and its primary key for a
delete. Use an explicit delete or unlink to remove something in fact mode. Omitting it from the
result leaves it in the store.

## Scope replacement

The host indexes the whole batch before calling the consumer once per entity of the declared
scope kind in that batch. The index keeps the first copy of a fact ID in the consumer's store. The
consumer can read that entity's indexed facts across its subscribed streams, including earlier
batches. The host refuses reads for other entities. It orders facts by their timestamp sort key,
then by stream and sequence number.

Return all the rows and links that the scope should own. The host writes new or changed values and
removes previously owned values that the result omits. An empty result clears the rows and links
the scope owns. The host identifies a row by its table and primary key and a link by its type and
ordered ends within the consumer's store. It refuses duplicate keys in a scope result, keys owned
by another scope, and links already stored without a scope. It also refuses explicit deletes and
unlinks in a scope result. Keep key equality consistent across lookup, ownership and deletion so
a real key returned as `2.0` can still identify the row stored as `2`.

## Batch commit

The host owns the writes. It refuses malformed operations and row changes outside the consumer's
declared tables and row shapes. A link write must use a declared type, have entity IDs of the
allowed kinds at both ends, and carry a confidence from zero to one and nonempty evidence. A link
can arrive before an endpoint's row because the host checks the ID and kind without looking for
the row.

For one batch from one stream, keep the rows, links and offset in the same transaction as the
applied fact IDs in fact mode or the fact index and scope ownership in scope mode. If the consumer
fails, the host refuses its output, or a write fails, the host tries to roll back the whole batch.
When a consumer task retries after a store or log error, it starts from the committed offsets.
Refused consumer output stops that consumer's task.

The host writes one change log entry in that transaction when the batch changes rows or links.
The entry's number counts commits with changes across the consumer's streams. Keep changes in
application order so a reader can see an insert followed by an update of the same key within one
batch. A nonempty batch can advance the stream offset and record facts without adding a change
log entry.
