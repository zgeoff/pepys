# Query snapshots

The API chooses the consumer versions for a store read before it runs the query work. It attaches
those versions read-only and starts a transaction so repeated reads within it see the same snapshot
of each store while the host commits changes. The reader stops if a required consumer has no current
version. When a read runs without an optional consumer, the query decides what answer it can give
from the stores it read.

```mermaid
flowchart LR
    request["Store read"] --> resolve["Resolve current versions"]
    resolve -->|Required version missing| unavailable["Return missing consumers"]
    resolve -->|Required versions present| attach["Attach available versions read-only"]
    attach --> read["Begin transaction and run work"]
```

The host builds a store from facts for each consumer. The version the host has published for readers
is current. See [Consumer versions](../store/consumer-versions.md).

## Version selection and transaction

The reader follows each consumer's current link to a version and attaches at most one store per
consumer name. A host swap after the reader resolves a link leaves that read on the selected
version. A later read follows the link again. The reported version identifies the store, whose rows
can still change between reads. The host advances consumers independently, so a join can combine
snapshots at different fact-log positions.

Keep the transaction and its attachments local to the store read so a later read can see commits to
the same version. On exit, the reader rolls back any open transaction and closes the connection if
Kysely initialized its driver. It holds a separate read-only handle so Turso can attach a store
while the host has it open for writing. When releasing a read's handles, the reader closes replaced
handles with no active reads.

The query builder combines declared entity views and links from the attached stores in `entity` and
`link_effective`. Use the query builder for the shared rows or qualify a consumer's own view in raw
SQL. See [Entities and links](entities-and-links.md) for what the views represent.

## Missing consumers

A plug-in query declares its required consumers in `reads`. The deployment check rejects a
declaration that names a consumer outside the deployment. At query time, a missing current link or
target leaves the reader without a version to attach. If resolution finishes with missing required
paths, the reader returns `no-current-version` with the consumer names and skips the handler. The
API returns `SERVICE_UNAVAILABLE`, which is HTTP 503 on `/rpc`. A database that fails to open or
attach fails the read even for an optional consumer, so the owner gets an error if a store is
broken.

The reader accepts optional consumers through `whenCurrent` and records the consumers whose paths
resolve as missing. `neighbourhood` uses this for all the deployment's consumers. On success, it
returns the graph it could read and names the skipped consumers in `skippedConsumers`, so the owner
can see when a store was absent from the walk.

`get_entity` requires the owning consumer when it looks up an ID of a known kind. The API returns
`SERVICE_UNAVAILABLE` if that consumer lacks a current version and `NOT_FOUND` for a miss in its
`entity` view. The API searches available alias stores first. An alias miss gives `NOT_FOUND` if the
search skipped nothing. If the search misses after skipping a store, the API returns
`SERVICE_UNAVAILABLE` because that store could hold the alias. After an alias resolves to a valid ID
of a known kind, the API reads the entity in a separate transaction that can see a different
version.
