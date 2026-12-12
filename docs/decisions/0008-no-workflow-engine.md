# 0008: No workflow engine

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Run pepys without a durable workflow engine. Queue scope work in the host and wait briefly to group
changes to the same scope. Run at most one job at a time per scope. After a restart, use the host's
saved progress to recover pending work from the fact log. During enrichment, record every result
from an external service as a fact.

Reconsider a workflow engine only if we run the host on several nodes or need long, multi-step
workflows for enrichment.

See [how the host processes scope work](../architecture/store/projections.md).

## Why

- The host can coordinate scope work on one node without an additional service.
- pepys can replay enrichment results from the fact log.

## Rejected alternatives

| Option                  | Why not                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restate virtual objects | With Restate, we would duplicate the host's scope coordination and recovery on one node. We would also store state on local disk outside the bucket. |
