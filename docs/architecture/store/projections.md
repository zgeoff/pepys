# Projections

The host turns facts from the log into rows and links that the owner can query. A fact consumer
returns changes for one fact at a time. For each entity it processes, a scope consumer returns every
row and link the scope should own. In either mode, the host commits the batch's changes and progress
together so it can resume from the store after a failure.

```mermaid
flowchart LR
    Batch["Batch from one fact stream"]
    Batch --> Fact["Fact consumer: changes per fact"]
    Batch --> Scope["Scope consumer: full result per entity"]
    Fact --> Commit["Host: one commit in the consumer store"]
    Scope --> Commit
```

A projection is the state a consumer builds from facts. A scope is the entity ID whose facts a scope
consumer uses to rebuild that entity's part of the projection. The host records the stream offset
and uses it to find the next record.

See the [fact log](../facts/fact-log.md) for fact identity and offsets,
[consumer versions](./consumer-versions.md) for how the host rebuilds and publishes a store, and
[entities and links](../reads/entities-and-links.md) for how queries combine projections.

## Fact changes

The host passes facts to the consumer in stream order. Before passing the next fact, it applies the
current fact's operations in the order returned. Within the batch, the consumer can look up earlier
writes by key in its declared read tables. If an older source update can arrive late, guard against
stale updates in the consumer. The pull request consumer checks the stored update time before
replacing a row.

The host records text fact IDs in the consumer's store and skips facts with a matching text ID, even
at a new offset. Return a complete row for an upsert and its primary key for a delete. Use an
explicit delete to remove a row or an explicit unlink to remove a link in fact mode. If you omit a
row or link from the result, the host leaves it in the store.

## Scope replacement

The host indexes the whole batch before calling the consumer once per entity of the declared scope
kind in that batch. In the consumer's store, the host indexes only the first copy of each fact ID.
The consumer can read that entity's indexed facts across its subscribed streams, including earlier
batches. The host refuses reads for other entities. It orders facts by their timestamp sort key,
then by stream and sequence number.

The host recomputes the whole scope for each batch that contains one of its facts, which makes
replaying a long scope slow. In a benchmark, the host took about four minutes to replay 10,000 facts
in one scope and 6.5 seconds to replay the same facts across 1,000 scopes
([spike results](https://github.com/zgeoff/pepys/blob/030102b/research/host-throughput/results.md#scope-mode-scope-length)).

Return all the rows and links that the scope should own. The host writes new or changed values and
removes previously owned values that the result omits. Return an empty result to clear the rows and
links the scope owns. The host identifies a row by its table and primary key and a link by its type
and ordered ends within the consumer's store. The host refuses duplicate keys in a scope result,
keys owned by another scope, and links already stored without a scope. Leave explicit deletes and
unlinks out of a scope result because the host refuses them. Keep key equality consistent across
lookup, ownership and deletion so a real key returned as `2.0` can still identify the row stored as
`2`.

## Batch commit

The host owns the writes. It refuses malformed operations and row changes outside the consumer's
declared tables and row shapes. When you write a link, use a declared type and an entity ID of an
allowed kind at each end. Include a confidence from zero to one and nonempty evidence. A link can
arrive before an endpoint's row because the host checks the ID and kind without looking for the row.

For one batch from one stream, keep the rows, links and offset in the same transaction as the
applied fact IDs in fact mode or the fact index and scope ownership in scope mode. If the consumer
fails, the host refuses its output, or a write fails, the host tries to roll back the whole batch.
When a consumer task retries after a store or log error, it starts from the committed offsets. When
the host refuses a consumer's output, that consumer's task stops.

The host writes one change log entry in that transaction when the batch changes rows or links. The
host numbers entries by counting commits with changes across the consumer's streams. Keep changes in
application order so a reader can see an insert followed by an update of the same key within one
batch. A nonempty batch can advance the stream offset and record facts without adding a change log
entry.
