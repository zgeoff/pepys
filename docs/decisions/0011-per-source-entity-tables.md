# 0011: Per-source entity tables with a shared view

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Keep one table per source for each kind of entity that pepys projects, with all the columns that
kind needs. Expose common columns through views and read those views together for cross-source
queries. Consider a generic table shared across sources only when a second source supplies the same
kind.

## Why

Keep every source-specific detail in the full table. Read across sources through views so that you
store each row once and always read its shared columns from the same row.

## Rejected alternatives

| Option                         | Why not                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Generic tables from the start  | With one source per kind, generic tables would lose source-specific detail and add nothing beyond the `kind` column. |
| A separate shared entity table | Storing a second copy of each row could give readers different values for the same row.                              |
