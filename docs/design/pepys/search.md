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

- Embed each question through enrichment's embed route using the [same champion version](./enrichment.md#job-versions) as the stored vectors.
- Find candidate vectors with Turso's exact vector search.

## Full-text search

- Index the same texts the embedding job reads, using Turso's Tantivy indexes in a consumer. Rank matches by BM25.

## Hybrid ranking

- Combine both rankings with reciprocal rank fusion and set `k = 60`.
- Return the expected entities first and in the expected order for each golden query.

## Link candidates

- Send only the top candidates from hybrid search to Jev for judgement.
