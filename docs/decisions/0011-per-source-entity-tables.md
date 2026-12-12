# 0011: Per-source entity tables with a shared view

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

For each kind of entity that pepys projects, keep one table per source. Include every column that
the kind needs in that table. Expose common columns through views and read those views together for
cross-source queries. Consider a generic table shared across sources only when a second source
supplies the same kind.

See [Shared views and traversal](../architecture/reads/entities-and-links.md#shared-views-and-traversal).

## Why

Keep every source-specific detail in the full table. Store each row once so that when you read
across sources through views, you always get the shared columns from that same row.

## Rejected alternatives

| Option                         | Why not                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| Generic tables from the start  | With one source per kind, you'd lose source-specific detail and gain only the `kind` column. |
| A separate shared entity table | If you stored each row twice, readers could get different values for the same row.           |
