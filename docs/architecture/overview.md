# From facts to queries

Ingest records source facts in an append-only log. The host reads the log and builds consumer stores that the API reads to answer the owner's queries. A stored delivery can succeed before its changes appear in a query. The host can rebuild a consumer store from the log when the way it reads facts changes.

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

A source fact records what a source reported about an entity, such as a pull request. A family's stream orders its facts in the log. A consumer defines how to turn facts from its input streams into rows and links. Its store is a Turso database for one version of that consumer.

## Delivery and replay

On `/webhook/github`, ingest checks the signature before the source turns a supported pull request update into a fact on `facts.github.pull_request`. Ingest checks each fact's stream and in-memory envelope before writing. A write can fail after some facts have reached the log, so keep retries safe even when part of the delivery is already stored. See [Fact log](facts/fact-log.md) for how ingest settles an uncertain append and [Source sync](facts/source-sync.md) for how pulls share the write path and save their progress.

The host runs consumers as WebAssembly modules that return operations. The host validates those operations and commits store changes with the stream offset, which tracks committed replay progress. Keep that commit together so a failed operation leaves replay at the last successful batch. See [Projections](store/projections.md) for what the host commits for each kind of consumer.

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

The host and API use the same local store at `PEPYS_STORE_DIR`, so the host can publish a version for the API to open without a call between the processes. The host builds a replacement beside the current version, which keeps the current store available during replay. See [Consumer versions](store/consumer-versions.md) for publication and recovery after an interrupted swap. In the local stack, s2-lite keeps the log in Garage. The API's OAuth database holds client and sign-in state apart from the fact log.

## Query answers and access

For `get_entity` by pull request ID, the API uses the entity kind to find the owning consumer and reads its current store. Without a published version of that store, the query returns `SERVICE_UNAVAILABLE`. A current store can still be behind ingest, so a missing row there cannot establish that the delivery failed. A query that follows links can see different replay positions because consumers advance independently. See [Entities and links](reads/entities-and-links.md) for cross-source links and [Query snapshots](reads/query-snapshots.md) for what a read holds steady and what happens when a store is missing.

The API runs the same query procedures through `/rpc` and, when configured, `/mcp`. MCP checks read access before it runs a tool. Keep `/rpc` on a restricted route because the API serves it without checking a caller credential. See [Access](reads/access.md) for the boundaries at both listeners.
