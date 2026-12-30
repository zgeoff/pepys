# From facts to queries

Ingest records source facts in an append-only log. The host reads the log and builds consumer
stores. The API reads those stores to answer the owner's queries. Ingest can finish storing a
delivery before you see its changes in a query. When you change how a consumer reads facts, the host
can rebuild its store from the log.

```mermaid
flowchart LR
    source[GitHub] -->|Supported, signed pull request webhook| ingest[Ingest]
    ingest -->|Append fact| log[S2 fact log]
    log -->|Replay| host[Host]
    host -->|Commit projection| store[Consumer store]
    store -->|Read current version| api[API]
    api -->|Return entity and row| client[Query client]
    client -->|get_entity| api
```

A source fact records what a source reported about an entity, such as a pull request. The log keeps
each family's facts in order in that family's stream. A consumer defines how to turn facts from its
input streams into rows and links. Its store is a Turso database for one version of that consumer.

## Delivery and replay

On `/webhook/github`, ingest checks the signature before the source turns a supported pull request
update into a fact on `facts.github.pull_request`. Ingest checks each fact's stream and in-memory
envelope before writing. Keep retries safe when a write fails after some facts from the delivery
have reached the log. See [Fact log](facts/fact-log.md) for how ingest settles an uncertain append
and [Source sync](facts/source-sync.md) for how pulls share the write path and save their progress.

The host runs consumers as WebAssembly modules that return operations. The host validates those
operations and commits store changes with the stream offset it uses to track committed replay
progress. Keep both writes in one commit so replay stays at the last successful batch if an
operation fails. See [Projections](store/projections.md) for what the host commits for each kind of
consumer.

## Processes and stores

```mermaid
flowchart LR
    subgraph bun[pepys start process]
        ingest[Ingest]
        api[API listener]
    end
    bun -->|Starts and supervises| host[Host process]
    ingest -->|Writes facts and pull cursors| log[S2 fact log]
    host -->|Reads facts| log
    host -->|Writes rows, links and offsets| store[(Consumer stores)]
    host -->|Records version lifecycle| state[(Host state)]
    api -->|Attaches read-only| store
    api -->|When MCP is enabled| auth[(OAuth database)]
```

The host and API share the local store at `PEPYS_STORE_DIR`, so the API can open a version the host
publishes without either process calling the other. The host builds a replacement beside the current
version so the current store stays available during replay. See
[Consumer versions](store/consumer-versions.md) for publication and recovery after an interrupted
swap. In the local stack, s2-lite keeps the log in Garage. The API keeps client and sign-in state in
its OAuth database, separate from the fact log.

## Query answers and access

When you pass a pull request ID to `get_entity`, the API finds the owning consumer by entity kind
and reads its current store. A row can be missing while the store catches up with ingest. When you
follow links, you can read from different replay positions because consumers advance independently.
See [Entities and links](reads/entities-and-links.md) for cross-source links and
[Query snapshots](reads/query-snapshots.md) for which data stays fixed during a read and what
happens when a store is missing.

Call typed queries at `/rpc` and the deployment's selected tools at `/mcp`. See
[Access](reads/access.md) for how to restrict RPC and choose what agents can read. To follow a
consumer's changes as they commit, read its [change feed](reads/change-feed.md) under `/rpc/feeds/`.

## Explore with MCP

Find literal text in titles, aliases or declared search columns with `pepys_search`. With
[search by meaning](./reads/search.md) on, it also lists the records that are near the query in
words or meaning. Filter by source, kind or UTC update time. Pass an ID or alias to `pepys_get` for
a summary and available source fields. Read a listed field as text with `pepys_inspect`.

Pass a starting ID or alias to `pepys_connections` to group its direct links by relationship,
direction and kind. Pass the same entity, a relationship and a direction to `pepys_related` to list
neighbours, with an optional kind filter. An `unresolved` neighbour has a link but no visible row.

Find the shortest path between two IDs or aliases with `pepys_path`. The result includes each link's
origin and confidence. Set `includeHubs` to follow high-volume relationships. If the search reaches
three hops or 1,000 link reads, choose closer endpoints.

## Ask a specialist

- Give `pepys_github_delivery` up to 20 pull request references, an environment and optionally a
  target. A null delivery means no match. A null milestone means pepys lacks evidence for that step.
- Give `pepys_telemetry_usage` a session or a UTC period with an inclusive start and exclusive end.
  Choose a configured sender if several match. Group by model, product or hour. Totals cover every
  group.
- Read individual prices and token counts with `pepys_telemetry_requests`. Filter by model or
  minimum uncached input tokens. Keep turn costs separate from request prices. Treat the known
  request total as a lower bound when a price is missing.

See [Query snapshots](reads/query-snapshots.md#mcp-coverage-and-pages) for incomplete results and
paging.
