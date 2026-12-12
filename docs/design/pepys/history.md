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
- Report an exact duration when both endpoints come from events. If either endpoint comes from
  observations, report a range.

- Rebuild each affected entity's transitions once per batch when its kind matches the
  [consumer's scope](../../architecture/store/projections.md#scope-replacement).
- Read indexed facts in timestamp order, including late arrivals.

## Past states

- To rebuild an entity's past state, use a consumer that indexes every stream with facts for the
  entity. Replay those facts through the requested time.

## The lake

```ts
// Compaction writes these records and recovery reads them.
type LakeRow = { seq_num: bigint; timestamp: Date; body: string };
// Parquet partitions are per stream and UTC day. Each stream has an offset.json file.
type LakeCheckpoint = { nextSeqNum: number };
```

- Copy new facts daily, starting at each stream's recorded offset.
- Before copying, remove files that start at or after that offset to avoid duplicates after a crash.
- Rebuild from the facts before each stream's recorded offset. If any of those facts are missing,
  fail the rebuild.
- With s2-lite stopped, run `pepys rebuild <consumer>` to read the lake through the fact log port and write to a fresh directory.

Use DuckDB for heavy analytics on the lake. Add DuckLake only if the owner queries the lake often.

In the
[escape hatch spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/parquet-escape-hatch/README.md),
rebuilding one consumer from the lake produced the same rows as replaying from s2-lite.

## Snapshots and restore

```ts
// The host copies the checkpointed database, including its committed offsets.
type StoreSnapshot = { consumer: string; version: string; database: Uint8Array };
```

- On the snapshot schedule, checkpoint each current store and copy it to the snapshots bucket.
- Restore the snapshot file and replay only the facts after its committed offsets.
- Start a new [change feed generation](./change-feed.md#generations) on restore.
