# 0019: The lake is plain Parquet

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Keep a copy of every fact in the lake as plain Parquet. Use the lake for recovery without s2-lite
and for heavy analytics. Use the store for "as of" queries.

## Why

With plain Parquet, you can recover facts without relying on any stream engine.

## Rejected alternatives

| Option                                     | Why not                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| DuckLake from the start                    | For a backup that you query occasionally, you don't need a catalog, snapshots, or schema management. |
| The lake as the source for "as of" queries | To answer those queries, you need the transitions and fact index in the store.                       |
