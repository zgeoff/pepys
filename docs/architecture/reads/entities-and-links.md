# Entities and links

You can follow a link from a voyage held by the logbook consumer to a pull request held by the
GitHub consumer. Consumers keep the source details in their own tables and expose entity summaries
for queries that span sources. A consumer can record a link by entity ID before either endpoint has
a summary. Queries combine the summaries and link evidence from the consumers they read.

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

An entity view shows a summary of a row in a consumer's table. An entity ID has the form
`<source>:<kind>:<id>`, where the first two parts identify the entity kind. A link is a consumer's
assertion of a named relationship from one entity ID to another. The consumer records the basis for
the assertion as evidence, such as the ID of the fact that supplied the citation. The consumer that
writes the assertion is its origin.

See [Projections](../store/projections.md) for how consumers replace their owned data and
[Query snapshots](./query-snapshots.md) for how queries attach consumer versions.

## Entity views

Keep the full row in the owning consumer's table and take the summary from that row. When you
deploy, pepys checks that each view uses its consumer's declared table and columns. Pepys allows at
most one view per kind, so a lookup can find the owner by kind. If you declare a deletion timestamp
in the view, rows with that timestamp set stay out of entity lookups and can remain in the
consumer's table.

`get_entity` uses the kind in the ID to find the owning view. It reads the summary from the
consumer's `entity` view and the full row from the owning table. Keep names that can change in
aliases so a rename can leave the ID and its links intact. The GitHub pull request consumer uses
GitHub's numeric ID and can keep old URL and shorthand aliases across a repository rename. Name the
alias table `<table>_alias`. If the input parses as an entity ID, the query looks up that ID. For
other input, it searches the declared alias tables. The query returns `NOT_FOUND` if it finds no
view owner or no matching summary. If an alias lookup misses while an alias consumer has no current
version, the query returns `SERVICE_UNAVAILABLE` because that consumer could hold the alias.

## Link evidence

To share a link type across consumers, declare the same list of allowed kinds for each end and agree
on whether the type is a hub. A hub can connect many entities. When you deploy, pepys rejects
conflicting declarations and endpoint kinds that no plug-in declares. The host checks that the
writing consumer declares the type, that both IDs match the kinds allowed at their respective ends,
that confidence is between zero and one, and that the evidence string is nonempty. The host checks
IDs without looking up rows, so consumers can write links across sources that advance at different
rates.

Keep one assertion per type and ordered pair of IDs in each consumer's store. The host records the
consumer as the origin, so two consumers can make the same assertion with different evidence and
confidence. You can remove either assertion and still read the other.

## Shared views and traversal

Use the query builder to read the shared views. It builds `entity` and `link_effective` from the
stores attached to the query and keeps all rows from their contributing views and link tables. The
store reader rejects raw queries with unqualified references to shared views in their fragments.
Qualify `entity` with a consumer name when you want that consumer's summaries.

`neighbourhood` starts from an ID of a known kind and follows links in both directions while
preserving the order of their endpoints. It refuses malformed IDs and unknown link types. It filters
by type and minimum confidence and leaves hub types out unless you include them. When the query
first follows a link, it keeps the row with the highest confidence among the candidates within that
hop's read limit. On a tie it keeps the first origin in read order. Read the shared link view when
you need all the assertions for a link.

The query expands each ID it reaches at most once. It looks up summaries after following the links,
so it can start from or pass through an ID without a visible row. It reports IDs with missing
summaries as unresolved and lists skipped consumers. It flags truncation when eligible link rows
exceed a hop's read limit or the total entity limit leaves new IDs out. Reaching the requested depth
alone leaves the flag unset.
