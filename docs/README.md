<div align="center">
  <h1>pepys documentation</h1>

  <p>How pepys is designed, built, and run.</p>

  <p>
    <a href="../README.md">README</a> •
    <a href="../AGENTS.md">Agent Guidelines</a>
  </p>
</div>

## Architecture

- [Overview](./architecture/overview.md) — Trace a delivery through each process and store from
  ingest to a query.
- [Fact log](./architecture/facts/fact-log.md) — Follow the checks ingest makes on IDs, offsets, and
  the log tail after a lost acknowledgment.
- [Source sync](./architecture/facts/source-sync.md) — Follow pushes and pulls through ingest, and
  find when ingest saves cursors and marks entities for resync.
- [Projections](./architecture/store/projections.md) — Follow fact and scope results as the host
  applies them and commits each batch.
- [Consumer versions](./architecture/store/consumer-versions.md) — See what identifies a version,
  how the host catches it up, and what readers see during the swap.
- [Entities and links](./architecture/reads/entities-and-links.md) — Follow entities and link
  evidence from each source into shared query results.
- [Query snapshots](./architecture/reads/query-snapshots.md) — Check which snapshots queries read
  and what happens when a consumer is missing.
- [Access](./architecture/reads/access.md) — Check how ingest verifies senders, how MCP checks read
  access, and where the deployment restricts RPC.

## Runbooks

- [Deploying pepys](./runbooks/deploying.md) — build the consumers, fetch the host, and start the
  processes.
- [Serving MCP](./runbooks/serving-mcp.md) — put `/mcp` on a public route, add a client and revoke a
  grant.
- [Releasing](./runbooks/releasing.md) — release a version, and what to do when a run fails.

## Design

- [Explore pepys through MCP](./design/mcp-exploration.md) — Find connections, inspect evidence and
  add specialist tools.
- [pepys design](./design/pepys/README.md) — the parts of pepys that are not fully built, and the
  index of their design docs.
- [Links](./design/pepys/links.md)
- [Enrichment](./design/pepys/enrichment.md)
- [Search](./design/pepys/search.md)
- [Change feed](./design/pepys/change-feed.md)
- [History](./design/pepys/history.md)
- [GitHub tables for six more kinds](./design/github-tables.md) — the consumers, tables, aliases and
  links of repositories, reviews, review comments, review threads, issue comments and issues.

## Decisions

- [0001: Object storage holds all durable state](./decisions/0001-object-storage-holds-all-state.md)
- [0002: s2-lite runs the log](./decisions/0002-s2-lite-runs-the-log.md)
- [0003: One stream per fact family](./decisions/0003-one-stream-per-fact-family.md)
- [0004: Events first, observations as the fallback](./decisions/0004-events-first.md)
- [0005: Compile consumers to WebAssembly with scriptc](./decisions/0005-consumers-compile-to-webassembly.md)
- [0006: Consumers return operations, and the host applies them](./decisions/0006-consumers-return-operations.md)
- [0007: Use Rust for the host and TypeScript for ingest, enrichment, and the API](./decisions/0007-rust-host.md)
- [0008: No workflow engine](./decisions/0008-no-workflow-engine.md)
- [0009: The store is Turso, one file per consumer](./decisions/0009-turso-store.md)
- [0010: The API queries with Kysely through its own Turso dialect](./decisions/0010-kysely-for-api-queries.md)
- [0011: Per-source entity tables with a shared view](./decisions/0011-per-source-entity-tables.md)
- [0012: Stable IDs from source database IDs, with aliases](./decisions/0012-stable-ids-and-aliases.md)
- [0013: Deletions become tombstones](./decisions/0013-tombstones.md)
- [0014: Link consumers split by extraction method](./decisions/0014-links-by-extraction-method.md)
- [0015: Enrichment runs in TypeScript and calls hosted models](./decisions/0015-enrichment-in-typescript-with-hosted-models.md)
- [0016: Hybrid search with local LEAF-IR embeddings](./decisions/0016-hybrid-search-with-leaf-ir.md)
- [0017: The change feed lives in the store and speaks Durable Streams](./decisions/0017-change-feed-in-the-store.md)
- [0018: Preview in development and deploy without approval](./decisions/0018-preview-and-up.md)
- [0019: The lake is plain Parquet](./decisions/0019-plain-parquet-lake.md)
- [0020: One API process with typed routes and explicitly selected MCP tools](./decisions/0020-api-stack.md)
- [0022: Consumers are core modules that read through host-written memory](./decisions/0022-consumers-are-core-modules.md)
- [0023: Contracts follow ports, strategies and champion-challenger](./decisions/0023-ports-strategies-champion-challenger.md)
- [0024: The scope of v1](./decisions/0024-v1-scope.md)
- [0025: The API runs its own OAuth server, and the owner signs in with a passkey](./decisions/0025-own-oauth-server-with-passkey.md)
- [0026: Each credential works only on the listeners it is bound to](./decisions/0026-credentials-bound-to-listeners.md)
- [0027: Keep `/rpc` off the public route](./decisions/0027-rpc-stays-off-the-public-route.md)
- [0028: Keep the OAuth database out of backups](./decisions/0028-no-backup-of-auth-db.md)
