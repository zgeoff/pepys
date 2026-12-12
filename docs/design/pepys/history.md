# History

- **Status:** not built.

To answer questions about the past, start with the same facts pepys keeps for the present. Use the
transition table to trace changes to each field of each entity and see whether each change was exact
or observed. To rebuild an entity's past state, replay its facts up to the requested time from a
scope consumer's fact index. The index covers only the streams the consumer subscribes to. A daily
compaction job copies new facts to Parquet for recovery and heavy analytics.

Start with the host's [scope consumer code](../../../crates/host/src/scope.rs) and
[fact index](../../../crates/host/src/fact_index.rs) when implementing transitions or past-state
queries.

```mermaid
flowchart LR
    Log[Fact log] --> Index[Scope fact index] --> Transitions[Transitions] --> API[History query]
    Index --> Replay[Past-state replay] --> API
    Log --> Lake[Daily Parquet copy] --> Recovery[Recovery replay]
```

## Transitions

```ts
// Scope consumer's transition table
type Transition = {
  entityID: EntityID;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  earliest: string;
  latest: string;
  fidelity: 'event' | 'observed';
};
```

| Fidelity | Comes from                        | Time                                 |
| -------- | --------------------------------- | ------------------------------------ |
| event    | a webhook or a source history API | exact                                |
| observed | two observations that differ      | a range between the two observations |

- When an event and observations describe the same change, keep the event transition.
- Report an exact duration when both ends come from events. Report a range otherwise.

Backfilled facts arrive after the live events they predate, so the log can hold facts out of
timestamp order. A [scope consumer](../../architecture/store/projections.md#scope-replacement)
rebuilds transitions once per batch for each entity ID in the batch that matches its scope kind. It
reads that entity's facts from its own index in timestamp order. When a late fact arrives, mark the
entity dirty and recompute its history.

## Past states

To rebuild an entity's state at a given time, replay its indexed facts up to that time from the
store of a scope consumer that subscribes to every stream with facts for that entity ID. Replaying
those facts is enough for most questions about what an entity looked like on a given day.

## The lake

```ts
// Compaction writes these records and recovery reads them.
type LakeRow = { seq_num: bigint; timestamp: Date; body: string };
// Parquet partitions are per stream and UTC day. Each stream has an offset.json file.
type LakeCheckpoint = { nextSeqNum: number };
```

- Copy new facts daily. Resume each stream at its checkpoint.

The recorded offset points to the next record to copy. At the start of each run, remove every file
whose first record is at or past that offset. If the job crashes after writing a file but before
recording the offset, the file starts at or past the recorded offset. Removing the file keeps the
lake from holding those records twice when the job copies them again.

If s2-lite fails, rebuild projections from the lake's facts before each stream's recorded offset.
Facts at or after that offset still depend on s2-lite. Use DuckDB to run heavy analytics against the
lake separately from the store. For example, query review time per month across two years.

The lake is plain Parquet. Add DuckLake only if you query the lake often. DuckLake adds a catalog,
snapshots and support for schema changes.

With s2-lite stopped, run `pepys rebuild <consumer>` to rebuild a consumer from the lake through the
lake adapter on the host's fact log port. The command writes to a separate new directory, as
`pepys preview` does. The command skips every file that starts at or past the recorded offset, using
the same rule compaction uses to remove files. The rebuild fails if the lake has a gap in its
records or holds fewer records than the recorded offset. In the
[escape hatch spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/parquet-escape-hatch/README.md),
rebuilding one consumer from the lake produced the same rows as replaying from s2-lite.

## Snapshots and restore

```ts
// The host copies the checkpointed database, including its committed offsets.
type StoreSnapshot = { consumer: string; version: string; database: Uint8Array };
```

- On the snapshot schedule, checkpoint each current store and copy it to the snapshots bucket.
- Restore its file and replay only facts after its committed offsets.
- Start a new [change feed generation](./change-feed.md#generations) on restore.
