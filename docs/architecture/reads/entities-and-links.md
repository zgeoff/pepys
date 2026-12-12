# Entities and links

The owner can follow a link from a voyage in a logbook to a pull request in GitHub even though
different consumers hold the two records. Consumers keep the source details in their own tables
and expose entity summaries for queries that span sources. A consumer can record a link by entity
ID before either endpoint has a summary. Queries combine the summaries and link evidence from the
consumers they read.

```mermaid
flowchart LR
    A[Logbook consumer] --> B[Voyage summary]
    A --> C[Citation evidence]
    D[GitHub consumer] --> E[Pull request summary]
    B --> F[Shared entity view]
    E --> F
    C --> G[Shared link view]
    F --> H[Neighbourhood query]
    G --> H
```

An entity view projects a summary from a consumer's table. An entity ID has the form
`<source>:<kind>:<id>`, where the first two parts identify the entity kind.
A link is a consumer's assertion that a named relationship runs from one entity ID to another.
Evidence records what the consumer based the assertion on, such as the ID of the fact that supplied
the citation. The consumer that writes the assertion is its origin.

See [Projections](../store/projections.md) for how consumers replace their owned data and
[Query snapshots](./query-snapshots.md) for how queries attach consumer versions.

## Entity views

Keep the full row in the owning consumer's table so the summary reflects the same row that holds
the source details. A deployment checks that a view refers to its consumer's declared table and
columns and refuses a second view for the same kind, so an ID's kind gives the lookup one place
to read. When the view declares a deletion timestamp, it hides rows with that timestamp set.
Those rows can remain in the consumer's table without appearing in an entity lookup.

`get_entity` uses the kind in the ID to find the owning view. It reads the summary from the
consumer's `entity` view and the full row from the owning table. Keep names that can change in
aliases so a rename can leave the ID and its links intact. The GitHub pull request consumer uses
GitHub's numeric ID and can keep old URL and shorthand aliases across a repository rename. Name
the alias table `<table>_alias`. The lookup treats text that parses as an entity ID as an ID and
searches the declared alias tables for other text. A missing view owner or matching summary yields
`NOT_FOUND`. If an alias lookup misses while an alias consumer has no current version, the query
returns `SERVICE_UNAVAILABLE` because that consumer could hold the alias.

## Link evidence

Let consumers share a link type when they declare identical lists of allowed kinds at each end and
agree on whether it is a hub, a type that can connect many entities. Deployment checks refuse
conflicting declarations and endpoint kinds that no plug-in brings. The host checks that the
writing consumer declares the type, that both IDs match the kinds allowed at their respective
ends, that confidence is between zero and one, and that the evidence string is nonempty. The host
checks IDs without looking up rows, so consumers can write links across sources that advance at
different rates.

Keep one assertion per type and ordered pair of IDs in each consumer's store. The host records the
consumer as the origin, so two consumers can make the same assertion with different evidence and
confidence. Removing one consumer's assertion leaves the other consumer's assertion available.

## Shared views and traversal

Use the query builder to read the shared views. It builds `entity` and `link_effective` from the
attached stores for the query, keeping all rows from the contributing views and link tables.
The store reader rejects a raw query if its fragments name an unqualified shared view.
Qualify `entity` with a consumer name when you want that consumer's summaries.

`neighbourhood` starts from an ID of a known kind and follows links in both directions while
preserving the order of their endpoints. It refuses malformed IDs and unknown link types. The walk
filters by type and minimum confidence and leaves hub types out unless the caller includes them.
For a link first followed at a given hop, it keeps the highest-confidence row among the candidates
within that hop's read limit. On a tie it keeps the first origin in read order. The shared link
view still holds the other assertions, so queries that need all evidence can read them there.

The walk expands each reached ID at most once. The query looks up summaries after walking and
reports IDs with missing summaries as unresolved, so the start or an intermediate endpoint can
take part without a visible row. The answer names skipped consumers and reports when a hop has more
eligible link rows or new IDs than it can keep.
