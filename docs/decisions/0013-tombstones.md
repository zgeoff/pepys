# 0013: Deletions become tombstones

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

When any source deletes an item, including an email, record a tombstone. Keep the fact in the log
and retain any blob. Keep the item in the projected view and mark it as deleted.

## Why

pepys uses the fact log as its source of truth, so it records deletions there to keep the history
complete.

## Rejected alternatives

| Option              | Why not                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| Purge deleted email | Purging would discard facts that pepys must keep. You cannot remove records from an append-only log. |
