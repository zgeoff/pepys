<div align="center">
  <h1>pepys documentation</h1>

  <p>How pepys is designed, built, and run.</p>

  <p>
    <a href="../README.md">README</a> •
    <a href="../AGENTS.md">Agent Guidelines</a>
  </p>
</div>

## Architecture

- [MCP tools](./architecture/queries/mcp-tools.md) — choose tools, explore records and read
  evidence.
- [Overview](./architecture/overview.md) — the path of a fact, the processes, the data, and the
  concerns that cut across the system.
- [Ingest](./architecture/ingest/ingest.md) — the receive routes, the checks, the answers and the
  settings.
- [Pull paths](./architecture/ingest/pull-paths.md) — the pull timers, the lock of a source, resync
  marks and saved cursors.
- [The fact log](./architecture/ingest/fact-log.md) — streams, the fact envelope, fact IDs, one
  append, and the ports with their fixtures.
- [Plug-ins and the build](./architecture/consumers/plug-ins-and-build.md) — what a plug-in
  declares, the glue, `pepys build`, `consumers.json` and the test store.
- [The host](./architecture/consumers/host.md) — the commands, fact mode, scope mode, the module
  boundary and the store files.
- [Versions](./architecture/consumers/versions.md) — what a version of a consumer is, and how the
  host makes one current.
- [Entities and links](./architecture/queries/entities-and-links.md) — entity IDs, the shared
  `entity` view and the link table.
- [The API](./architecture/queries/api.md) — the store reader, the core queries and the router.
- [The OAuth server](./architecture/queries/oauth-server.md) — grants for MCP clients, the owner's
  passkey, the bearer check and the guards on each request.
- [The GitHub plug-in](./architecture/plug-ins/github.md) — the webhook, the tie rule, the recovery
  and resync pulls, deploys and the delivery query.
- [The telemetry plug-in](./architecture/plug-ins/telemetry.md) — the OTLP paths, the sender proof,
  the consumers and the session query.
- [The telemetry forwarder](./architecture/plug-ins/telemetry-forwarder.md) — the receiver, spool
  files, send loop, identity token and `install` command of a machine outside impz.

## Runbooks

- [Deploying pepys](./runbooks/deploying.md) — build the consumers, fetch the host, and start the
  processes.
- [Serving MCP](./runbooks/serving-mcp.md) — put `/mcp` on a public route, add a client and revoke a
  grant.
- [Releasing](./runbooks/releasing.md) — release a version, and what to do when a run fails.

## Design

- [Explore Pepys through MCP](./design/mcp-exploration.md) — how agents find connections and inspect
  evidence, and how plug-ins add specialist tools.
- [pepys design](./design/pepys/README.md) — the parts of pepys that are not fully built, and the
  index of their design docs.
- [Auth for the API](./design/api-auth/README.md) — service tokens on the tailnet and cluster `/rpc`
  routes, and the listeners that check them.
- [GitHub tables for six more kinds](./design/github-tables.md) — the consumers, tables, aliases and
  links of repositories, reviews, review comments, review threads, issue comments and issues.
- [Spikes](../research/README.md) — the experiments that settle the design's open questions.

## Decisions

- [0001: Object storage holds all durable state](./decisions/0001-object-storage-holds-all-state.md)
- [0002: s2-lite runs the log](./decisions/0002-s2-lite-runs-the-log.md)
- [0003: One stream per fact family](./decisions/0003-one-stream-per-fact-family.md)
- [0004: Events first, observations as the fallback](./decisions/0004-events-first.md)
- [0005: Consumers compile to WebAssembly with scriptc](./decisions/0005-consumers-compile-to-webassembly.md)
- [0006: Consumers return operations, and the host applies them](./decisions/0006-consumers-return-operations.md)
- [0007: The host is written in Rust, everything else in TypeScript](./decisions/0007-rust-host.md)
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
- [0018: Deploys run as preview and up](./decisions/0018-preview-and-up.md)
- [0019: The lake is plain Parquet](./decisions/0019-plain-parquet-lake.md)
- [0020: One API process with typed routes and explicitly selected MCP tools](./decisions/0020-api-stack.md)
- [0021: Rust tooling](./decisions/0021-rust-tooling.md)
- [0022: Consumers are core modules that read through host-written memory](./decisions/0022-consumers-are-core-modules.md)
- [0023: Contracts follow ports, strategies and champion-challenger](./decisions/0023-ports-strategies-champion-challenger.md)
- [0024: The scope of v1](./decisions/0024-v1-scope.md)
- [0025: The API runs its own OAuth server, and the owner signs in with a passkey](./decisions/0025-own-oauth-server-with-passkey.md)
- [0026: Each credential works only on the listeners it is bound to](./decisions/0026-credentials-bound-to-listeners.md)
- [0027: Only MCP and the OAuth paths are public, and /rpc stays off the internet](./decisions/0027-rpc-stays-off-the-public-route.md)
- [0028: mcp-auth.db has no backup](./decisions/0028-no-backup-of-auth-db.md)
