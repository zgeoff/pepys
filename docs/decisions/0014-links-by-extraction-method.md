# 0014: Link consumers split by extraction method

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Give each extraction method its own link consumer. Query links across methods and exclude retracted
links. Record blame links for every merged pull request. Callers decide what counts as a fix and
apply that filter at query time.

See [Entities and links](../architecture/reads/entities-and-links.md) for link queries.

## Why

Fix and replay each method separately. Each method has its own cost, determinism and dependencies.

As review findings become available, callers can change what counts as a fix and reuse the same
blame links.

## Rejected alternatives

| Option                       | Why not                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| One consumer per link type   | One method can find several link types, and several methods can find the same type.    |
| One consumer for all methods | If any method has a bug, you have to replay all links.                                 |
| Blame only on fixes          | You have to rerun blame on old pull requests whenever you change what counts as a fix. |
