# Search

- **Decision records:** [0016](../../decisions/0016-hybrid-search-with-leaf-ir.md)

An agent that searches pepys today must guess the words a record uses. `pepys_search` keeps its
literal matches first, and then lists the records that are nearest in words and in meaning. The API
embeds the text itself, on the CPU, and keeps the vectors in one Turso file that it can rebuild at
any time.

## Shape

```mermaid
flowchart LR
  store[(Consumer stores)] --> pass[index pass in the API]
  pass --> encoder[LEAF-IR encoder]
  encoder --> index[(search.db)]
  agent -->|pepys_search| search
  store -->|literal matches| search
  index -->|nearest words and meaning| search
```

## Contracts

```ts
const page = await client.callTool('pepys_search', { query: 'stop two deploys running at once' });
// → { items: [{ id: 'github:pull_request:77', kind: 'github:pull_request',
//               title: 'ci: queue the release job', match: 'similar' }],
//     total: 63, live: true, nextCursor: '…' }
```

```ts
// The search tool's page item, in @pepys/api
interface SearchItem {
  // …existing fields
  match: 'text' | 'similar'; // text: the title, an alias or a search column holds the query
}
```

```ts
// @pepys/kit
interface Presentation<Row> {
  // …existing fields
  searchField?: string; // a key of `fields`: its text joins the title in the search index
}

// source-github, the pull request's presentation
definePresentation({
  // …existing fields
  search: ['number', 'merge_commit_sha'], // columns that a literal match reads
  searchField: 'body', // the field that the index reads
});
```

```ts
// @pepys/api. Adapters: LEAF-IR on the ONNX runtime, and a fake for tests.
interface Encoder {
  id: string; // changes with the model's files and with any rule under Encoder in Constraints
  encodeQuery(text: string): Promise<Float32Array>; // unit length, 768 numbers
  encodeRecord(title: string, body: string): Promise<Float32Array>;
  close(): Promise<void>;
}
```

```sh
# Downloads the model's pinned files, checks each SHA-256 and skips the files already right
pepys search-model <model_folder>

# The API's setting. Without it, search returns only literal matches.
PEPYS_SEARCH_MODEL_DIR=<model_folder>

# Turns off the ONNX runtime's telemetry. Set it on the API process: the runtime reads the
# environment that the process started with.
ORT_DISABLE_TELEMETRY=1
```

```text
search.db, in PEPYS_STORE_DIR
  meta    encoder ID
  item    id (primary key), kind, updated_at, title, body without HTML comments;
          full-text index on title and body
  vector  id (primary key), vector
```

## Constraints

Ranking:

- An identifier is a query of one word that holds a digit, such as a commit hash, `acme/api#412` or
  a ticket key.
- Results come in this order, with the newest first inside each of the first three:
  1. a title, alias or search column equals the query;
  2. the query is an identifier, and an alias or search column starts with it;
  3. a title, alias or search column contains the query;
  4. similar records.
- The first three, and `match`, apply with or without the model setting. The setting adds only the
  similar records.
- Similar records are the first 50 by words and the first 50 by meaning, after the filters, merged
  by reciprocal rank fusion with k set to 60. A rank by meaning counts three times a rank by words.
  A tie goes to the better rank by words. A record that also matches literally shows as `text`.
- An identifier gets similar records by words only, so an unknown hash finds nothing.
- The search splits a query at spaces, quotes each part as one phrase and matches any of them. So
  `acme/api#412` never matches on `api` alone, and punctuation never fails a search.
- The index applies the filters. A record appears once, with the title in its entity view, and only
  while that view shows it.
- `total` counts the literal matches and the similar records together.
- When the index or the encoder fails during a search, the search fails and the API logs the error.
- A client can search only the kinds in the deployment's `mcp.kinds`. The index holds a kind only
  when its `searchField` is also in `mcp.fields`.

Index:

- One pass runs at start and then 30 seconds after the last pass ends. A failed pass logs its error,
  and the next one runs on time.
- A pass reads every record of a consumer until one pass completes after the API's start, and again
  when the consumer's version changes. That picks up a change in how a consumer or a presentation
  reads the text. Any other pass compares each record's ID and update time with the index, and reads
  only the records that differ.
- A pass removes the records that are gone, and embeds a record only when its title or body changed.
- A pass reads, embeds and commits 50 records at a time, because the stored payloads don't fit in
  the API's memory together.
- A pass changes nothing for a consumer that has no current version.
- The API serves searches while a pass runs, and never waits for the first pass.
- When `search.db` is missing, is corrupt or holds another encoder ID, the API builds it again. When
  a lock or a permission stops the API from opening it, the API refuses to start and names the file.
- When a model file is missing or has the wrong SHA-256, the API refuses to start and names the
  `pepys search-model` command.

Encoder:

- The model is `MongoDB/mdbr-leaf-ir` at revision `4262131b32c3182bd06e67e92ae69d7bd66e0c5c`, with
  its q8 weights.
- A record's input is `[CLS] title [SEP] body [SEP]`, 256 tokens at most with its special tokens.
  The body gives way first, then the title, and the last `[SEP]` stays. Token type IDs are all 0.
- The index removes HTML comments from the body. The encoder reads at most the first 2,048
  characters of what is left.
- A query's input is `Represent this sentence for searching relevant passages: ` and the query, cut
  to 512 tokens.
- The encoder embeds one text per run on 2 threads, because a q8 vector changes with its batch.
- The API loads the ONNX runtime only when the setting is present. A compiled API without the
  setting starts with no runtime on disk. With the setting, the deployment ships the runtime's two
  shared libraries beside the binary.
- When the model setting is present and `ORT_DISABLE_TELEMETRY` isn't `1`, the API refuses to start
  and names the variable. Someone who runs pepys elsewhere would never notice the telemetry.

## Decisions

- **Search runs LEAF-IR on the server's own CPU, and merges words with meaning.**
  [0016](../../decisions/0016-hybrid-search-with-leaf-ir.md)
- **No enrichment service.** The owner cancelled it, and the model needs no service of its own.

## Designer's calls and assumptions

- **The API embeds and writes the index.** The API must load the model to embed each question, so a
  second process would load it twice. Writing each vector as a fact is turned down: LEAF-IR gives
  the same vector for the same text at no cost, so there is no answer to preserve.
- **The encoder lives in `@pepys/api`, with no adapter package of its own.** The API is its one
  caller. A package would spare other installs the runtime's 300 MB, and every deployment would have
  to install it and pass it in.
- **A wrong model file stops the API.** The owner turned the setting on, so a deploy that lacks the
  model fails where the owner sees it. Serving literal matches alone would hide the fault.
- **A failed index fails the search, exact matches included.** An answer without the similar records
  looks complete, and the agent would trust it.
- **Meaning counts three times as much as words.** On 120 searches reworded to share no words with
  the title, an equal merge found 30% in the first ten and this one finds 39%.
- **`pepys_search` changes, and no tool is added.** An agent picks one search tool without choosing
  between two that overlap.
- **The q8 weights replace fp32.** On the owner's pull requests both find the right one equally
  often, and q8 is a quarter of the size.
- **One vector per record.** Vectors for every part of the body found no more, took nine times the
  space and nine times the work.
- **Turso's full-text index keeps its default settings.** Extra weight on the title made reworded
  questions find less.

## Accepted risks

- **A hash of a commit on a pull request's branch finds nothing.** It reaches an agent that holds a
  branch commit. It sees an empty answer and can search the title.
- **Similar records are missing while the first pass runs.** It reaches an agent that searches in
  the minutes after the model first arrives or changes. It still gets every literal match.
- **A change shows up by meaning up to a minute late.** It reaches an agent that looks for a pull
  request opened seconds ago, whose title it can already match.
- **A record changed twice in the same second can keep its older text in the index.** It reaches an
  agent that searches for the newer words. The record's next update or the API's next start puts it
  right.
- **A single word with a digit, such as `oauth2`, finds nothing by meaning.** The agent still gets
  every record that holds the word, and can add a second word.
- **A common word lists every literal match before the similar records.** The agent sees `text` on
  each one, and can search with more words.
- **A pass between two pages can repeat or skip a similar record.** It reaches an agent that pages
  while records change. Every list tool already works this way.
- **A search with no good answer still lists similar records.** The agent sees `similar` on each one
  and judges by the titles.
- **Everyone who installs `@pepys/api` downloads the ONNX runtime,** about 300 MB on disk, whether
  or not they use it. They see it in the install.

## Builder decides

- The names of internal functions and files.
- How the similar records' position goes into the page key.
- The wording of each message and of the tool's description.

## Out of scope

- Other kinds of record. A kind joins when its presentation names a `searchField`.
- An approximate vector index. An exact scan of every pull request takes under 0.1 seconds.
