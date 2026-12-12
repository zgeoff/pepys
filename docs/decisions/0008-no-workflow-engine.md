# 0008: No workflow engine

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Run pepys without a durable workflow engine. Queue scope work in the host and wait briefly to group
changes to the same scope. Run at most one job at a time per scope. After a restart, use the host's
saved progress to recover pending work from the fact log. During enrichment, record every result
from an external service as a fact.

Reconsider a workflow engine only if the host runs on several nodes or enrichment needs long,
multi-step workflows.

## Why

- The host can coordinate scope work on one node without an additional service.
- pepys can replay enrichment results from the fact log.

## Rejected alternatives

| Option                  | Why not                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| Restate virtual objects | Restate duplicates scope coordination and recovery on one node. It adds local disk state outside the bucket. |
