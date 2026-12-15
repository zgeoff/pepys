# 0009: The store is Turso, one file per consumer

- Date: 2026-10-22
- Updated: 2026-10-24
- Decided by: the owner
- Status: decided

## Decision

The host writes the store with embedded Turso and turns off multi-version concurrency control. Give
each consumer its own database file for its tables, offsets and change log. Readers use a separate
read-only connection for each database. The host uses `rusqlite` as the fallback on database files
both engines can read.

See [batch commits](../architecture/store/projections.md#batch-commit).

## Why

- The host uses one writer per database, so it does not need concurrent writes to the same file.
- With the tables, offsets and change log in one database, the host commits each batch in one
  transaction.
- The host can switch to `rusqlite` without migrating files that both engines can read because Turso
  uses the SQLite file format. In the Turso 0.8.3 spike, `sqlite3` could not open databases with
  Turso full-text indexes. We did not verify whether `rusqlite` could open those databases.

## Rejected alternatives

| Option                        | Why not                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Plain SQLite with attachments | If we attached one database per consumer, we would exceed SQLite's limit (10 by default, 125 at most in 2026-10). |
| DuckDB                        | Its analytics engine was slow for many small upserts (2026-10).                                                   |
| Postgres                      | The owner excludes it from the pepys stack.                                                                       |
| One shared database file      | Consumers would share ownership, database swaps and batch transactions.                                           |
| Long-lived attachments        | With Turso 0.8.3, readers kept reading the snapshot from when they attached a database and missed later commits.  |
