# 0006: Consumers return operations, and the host applies them

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

A consumer reads through typed host calls and returns a list of write operations. The host checks
the consumer's authority for every operation before applying any of them.

See [how the host applies operations](../architecture/store/projections.md).

## Why

- Consumers stay pure because only the host performs writes.
- The host can check ownership directly from the list.
- Give two consumer versions the same inputs and results from host reads, then compare the lists
  they return.
- To test a consumer, pass in facts and assert directly on the list it returns.

## Rejected alternatives

| Option                | Why not                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Host calls for writes | Developers would have to capture write calls in tests and when comparing versions.                                         |
| SQL strings for reads | SQL widens the module interface. As of 22 October 2026, we had yet to confirm that the consumer compiler supported Kysely. |
