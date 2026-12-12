# 0010: The API queries with Kysely through its own Turso dialect

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Write API store queries with Kysely. Connect Kysely to the Turso TypeScript bindings with a custom
dialect that reuses Kysely's SQLite components. Derive query types from consumer declarations.

## Why

- Developers can see the SQL they build with Kysely and get TypeScript checks as they compose
  queries that vary by request.
- Developers use the same schema across languages because the query types, the consumer boundary
  and the host's view of the tables all come from consumer declarations.

## Rejected alternatives

| Option                                   | Why not                                                                     |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| SQL files with generated typed functions | Harder to build queries that vary by request, such as a neighbourhood walk. |
| A second query tool alongside Kysely     | Both tools would serve the same purpose.                                    |
