# 0010: The API queries with Kysely through its own Turso dialect

- Date: 2026-10-22
- Updated: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Write API store queries with Kysely. Connect Kysely to the Turso TypeScript bindings with a custom
dialect that reuses Kysely's SQLite components. Derive query types from consumer declarations.

See [how the API serves queries](../architecture/overview.md#query-answers-and-access).

## Why

- With Kysely, developers can see the SQL and get TypeScript checks as they build queries that vary
  by request.
- Developers use the same schema across languages because the query types, the consumer boundary and
  the host's view of the tables all come from consumer declarations.

## Rejected alternatives

| Option                                   | Why not                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| SQL files with generated typed functions | Developers would find request-specific queries like a neighbourhood walk harder to build. |
| A second query tool alongside Kysely     | Developers would use two tools for the same purpose.                                      |
