# Query snapshots

Before running the query, the API chooses which consumer versions to read, attaches them read-only
and starts a transaction. Within that transaction, the query sees the same snapshot of each store on
repeated reads while the host commits changes. The reader stops if a required consumer has no
current version. If an optional consumer is missing, the query uses the stores it could read to
determine what it can return.

```mermaid
flowchart LR
    request["Store read"] --> resolve["Resolve current versions"]
    resolve -->|Required version missing| unavailable["Return missing consumers"]
    resolve -->|Required versions present| attach["Attach available versions read-only"]
    attach --> read["Begin transaction and run work"]
```

The host builds a store from facts for each consumer. The current version is the one the host has
published for readers. See [Consumer versions](../store/consumer-versions.md).

## Version selection and transaction

The reader follows each consumer's current link to a version and attaches at most one store per
consumer name. If the host swaps a version after the reader resolves a link, the reader keeps using
the version it selected. A later read follows the link again. Use the reported version to identify
the store. Its rows can change between reads. The host advances consumers independently, so a join
can combine snapshots at different fact-log positions.

Keep the transaction and its attachments local to the store read so a later read can see commits to
the same version. On exit, the reader rolls back any open transaction and closes the connection if
Kysely initialized its driver. It holds a separate read-only handle so Turso can attach a store
while the host has it open for writing. When the reader releases a read's handles, it closes any
replaced handles that no active read uses.

The query builder combines declared entity views and links from the attached stores in `entity` and
`link_effective`. Use the query builder for the shared rows or qualify a consumer's own view in raw
SQL. See [Entities and links](entities-and-links.md) for what the views represent.

## Missing consumers

Declare a plug-in query's required consumers in `reads`. The deployment check rejects any consumer
declared in `reads` that is outside the deployment. At query time, the reader can attach a version
only if the current link and its target exist. If the reader finishes resolving links and any
required path is missing, it returns `no-current-version` with the names of the missing consumers
and skips the handler. The API returns `SERVICE_UNAVAILABLE`, which is HTTP 503 on `/rpc`. If the
reader cannot open or attach a database, it fails the read and the owner gets an error even for an
optional consumer.

Pass optional consumers in `whenCurrent`. The reader records which consumers have no path when it
resolves the links. `neighbourhood` passes all the deployment's consumers in `whenCurrent`. On
success, it returns the graph it could read. Check `skippedConsumers` for the names of the consumers
whose stores it skipped.

`get_entity` requires the owning consumer when it looks up an ID of a known kind. The API returns
`SERVICE_UNAVAILABLE` if that consumer lacks a current version and `NOT_FOUND` for a miss in its
`entity` view. The API searches available alias stores first. If the API searches every alias store
and finds no match, it returns `NOT_FOUND`. If it finds no match after skipping a store, it returns
`SERVICE_UNAVAILABLE` because that store could hold the alias. If the API resolves the alias to a
valid ID of a known kind, it reads the entity in a separate transaction, where it can see a
different version.

## MCP coverage and pages

Check `skippedSources` before treating an exploration result as complete. Specialist tools require
their declared consumers to have a current version.

Request 1 to 20 matches per list page. The default is 10. Repeat the filters and pass `nextCursor`
as `cursor` until there is no next cursor. You may get fewer matches because each answer must fit in
12,000 bytes of compact UTF-8 JSON, even when the client receives both text and structured copies.

Each page reads live data, so rankings can change between calls. Start again without a cursor if
consumer versions or the inspected text change.

When you write a paged tool, declare schemas for the item and full sort key, including a stable
tie-breaker. Return fixed metadata and the full match count. Return only rows after the cursor, up
to one more than requested, and include each row's key. The API keeps whole rows and resumes after
the last row sent.
