# History

- **Status:** not built.

pepys answers questions about the past from the same facts it keeps for the present. A transition
table records how each field of each entity changed, and marks each step as exact or observed. To
rebuild an entity's past state, replay its facts up to the requested time from a scope consumer's
fact index. The index covers only the streams the consumer subscribes to. A daily compaction job
copies the facts into Parquet files in the lake bucket, which gives a copy of the log that does not
depend on s2-lite and a place for heavy analytics.

## Transitions

A transition row holds the entity, the field, the old value, the new value, the earliest time the
change could have happened, the latest time, and its fidelity.

| Fidelity | Comes from                        | Time                                 |
| -------- | --------------------------------- | ------------------------------------ |
| event    | a webhook or a source history API | exact                                |
| observed | two observations that differ      | a range between the two observations |

When an event and a pair of observations describe the same change, the event wins and the observed
transition is dropped. A query such as "time in review" is exact where webhooks arrived, and carries
a range where a webhook was lost.

Backfill arrives after the live events it predates, so order in the log is not order in time. A
[scope consumer](../../architecture/store/projections.md#scope-replacement) rebuilds transitions
once per batch for each entity ID in the batch that matches its scope kind. It reads that entity's
facts from its own index in timestamp order. A late fact marks the entity dirty, and its history
recomputes.

## Past states

To rebuild an entity's state at a given time, replay its indexed facts up to that time from the
store of a scope consumer that subscribes to every stream with facts for that entity ID. Most "what
did this look like on that day" questions need nothing more.

## The lake

A compaction job in `@pepys/compaction` runs daily and appends the new facts from each stream to
Parquet files in the lake bucket, by stream and by day. It records the stream offset it reached, so
it resumes where it stopped.

The recorded offset is the next record to copy. A run that crashes after it writes a file, and
before it records the offset, leaves a file that starts at or past that offset. The next run would
write those records again, and the lake would hold them twice. Each run therefore starts by removing
every file whose first record is at or past the recorded offset.

The lake is the escape hatch for s2-lite: if s2-lite fails, the facts survive in a format that no
stream engine owns, and every projection rebuilds from them. It also serves heavy analytics, such as
review time per month across two years, through DuckDB, away from the store.

The lake is plain Parquet. DuckLake, which adds a catalog, snapshots and schema changes on top,
joins only if the lake gets queried often.

The host's fact log port has a lake adapter, so `pepys rebuild <consumer>` rebuilds a consumer from
the lake with s2-lite stopped. The rebuild writes to a new directory to the side, as `pepys preview`
does. It ignores each file that starts at or past the recorded offset, the same files compaction
removes. The rebuild refuses a lake with a gap in its records, and a lake that holds fewer records
than the recorded offset. The
[escape hatch spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/parquet-escape-hatch/README.md)
rebuilt one consumer from the lake and got the same rows as a replay from s2-lite.
