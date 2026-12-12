# 0019: The lake is plain Parquet

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Keep a copy of every fact in the lake as plain Parquet. Use the lake to recover facts without
s2-lite and to run heavy analytics. Use the store for "as of" queries.

## Why

You can use plain Parquet to
[recover facts without relying on any stream engine](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/parquet-escape-hatch/README.md).

## Rejected alternatives

| Option                                     | Why not                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| DuckLake from the start                    | You can query the backup occasionally without a catalog, snapshots, or schema management.           |
| The lake as the source for "as of" queries | You need the store's transitions and fact index to answer those queries.                             |
