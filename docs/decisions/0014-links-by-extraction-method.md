# 0014: Link consumers split by extraction method

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Give each extraction method its own link consumer. Query links across methods and exclude retracted
links. Record blame links for every merged pull request. Callers decide what counts as a fix and
apply that filter at query time.

## Why

Each method has its own cost, determinism and dependencies. Fix and replay each method on its own.

Callers can refine what counts as a fix as review findings become available, using the same blame
links.

## Rejected alternatives

| Option                       | Why not                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| One consumer per link type   | One method can find several link types, and several methods can find the same type. |
| One consumer for all methods | A bug in any method forces a replay of all links.                                   |
| Blame only on fixes          | Every change to the fix rule requires rerunning blame on old pull requests.         |
