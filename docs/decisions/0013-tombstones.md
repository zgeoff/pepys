# 0013: Deletions become tombstones

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

When any source deletes an item, including an email, pepys records a tombstone. It keeps the
fact in the log and retains any blob. In the projected view, pepys keeps the item and marks it as
deleted.

## Why

pepys uses the fact log as its source of truth, so it records deletions there to keep the history
complete.

## Rejected alternatives

| Option              | Why not                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| Purge deleted email | Purging would break the rule that pepys keeps every fact. An append-only log cannot remove records. |
