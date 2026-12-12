# Search

- **Status:** not built.

For a plain-text question about the owner's data, pepys runs full-text and vector searches.
Full-text search finds exact terms, such as a ticket key, an error string or a commit SHA. Vector
search over LEAF-IR embeddings finds text that means the same thing with different words. pepys
merges the rankings with reciprocal rank fusion. People, scripts and agents use the same search that
pepys uses to find candidates for link judgement.

Read the [store reader](../../../packages/api/src/store-reader/create-store-reader.ts) to see how
the API queries consumer tables.

```mermaid
flowchart LR
    Query[Search text] --> FTS[Full-text search] --> Merge[Rank fusion]
    Query --> Embed[Embed search text] --> Nearest[Vector search] --> Merge
    Merge --> Results[Ranked entities]
```

```ts
const results = await search({ text: 'upload retry' }); // ranked by relevance

// API search query
type SearchInput = { text: string };
type SearchResult = { entityID: EntityID }[];
```

## Embeddings

pepys embeds text locally because LEAF-IR runs on the CPU. LEAF-IR is a small retrieval model built
for short queries against longer documents. The embedding job in [enrichment](./enrichment.md)
embeds each extracted email text and each pull request and issue text, and writes each vector as a
fact. A consumer projects the vectors into a Turso table.

The API calls enrichment's embed route to embed each question. The route uses the same
[champion embedding version](./enrichment.md#job-versions) that enrichment used for the stored
vectors. The API takes the nearest stored vectors as candidates. Turso's exact vector search is fast
enough for the volume of data one person produces, so pepys needs no approximate index.

## Full-text search

Turso builds full-text indexes with tantivy and ranks matches with BM25. A consumer owns the index
over the same texts the embedding job reads.

## Hybrid ranking

Full-text search can miss paraphrases, and vector search can miss exact identifiers. Reciprocal rank
fusion includes matches from both searches. It uses only each result's rank, so pepys can merge the
rankings without calibrating scores between the two engines. pepys sets the fusion constant k to 60.

- Each golden query returns the expected entities first, in the expected order.

## Link candidates

Use hybrid search to find pairs for Jev to judge. For example, find the emails within a time window
that most closely match an issue's text. Jev judges only the pairs it receives. Send Jev only the
top candidates to keep model calls to a small fraction of all possible pairs.
