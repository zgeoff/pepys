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
and reads its current store. If the store has no published version, the API returns
`SERVICE_UNAVAILABLE`. You can't tell whether a delivery failed from a missing row because the
current store can lag behind ingest. When you follow links in a query, you can read from different
replay positions because consumers advance independently. See
[Entities and links](reads/entities-and-links.md) for cross-source links and
[Query snapshots](reads/query-snapshots.md) for which data stays fixed during a read and what
happens when a store is missing.

The API runs query procedures through `/rpc`. When you enable MCP, the API runs the same procedures
through `/mcp`. MCP checks read access before it runs a tool. Keep `/rpc` on a restricted route
because the API serves it without checking a caller credential. See [Access](reads/access.md) for
the boundaries at both listeners.
