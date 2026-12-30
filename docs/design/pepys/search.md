# Search

- **Decision records:** [0016](../../decisions/0016-hybrid-search-with-leaf-ir.md)

An agent that searches pepys today must guess the words a record uses. `pepys_search` keeps its
exact and literal matches first, in today's order, and then lists the records that are nearest in
words and in meaning. The API embeds the text itself, on the CPU, and keeps the vectors in one Turso
file that it can rebuild at any time.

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
//               title: 'ci: queue the release job', match: 'related' }],
//     total: 63, live: true, nextCursor: '…' }
```

```ts
// The search tool's page item, in @pepys/api
interface SearchItem {
  // …existing fields
  match: 'text' | 'related'; // text: the title, an alias or a search column holds the query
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
  search: ['number', 'merge_commit_sha'],
  searchField: 'body',
});
```

```ts
// @pepys/api. Adapters: LEAF-IR on the ONNX runtime, and a fake for tests.
interface Encoder {
  id: string; // changes with the model's files and with how a text is cut
  encodeQuery(text: string): Promise<Float32Array>; // unit length, 768 numbers
  encodeRecord(title: string, body: string): Promise<Float32Array>;
  close(): Promise<void>;
}
```

```sh
# Downloads the model's pinned files and checks each SHA-256
pepys search-model <model_folder>

# The API's setting. Without it, search returns only literal matches, as it does without an index.
PEPYS_SEARCH_MODEL_DIR=<model_folder>
```

```text
search.db, in PEPYS_STORE_DIR
  meta    encoder ID
  item    id (primary key), kind, updated_at, title, body; full-text index on title and body
  vector  id (primary key), vector
```

## Constraints

Ranking:

- An identifier is a query of one word that holds a digit, such as a commit hash, `acme/api#412` or
  a ticket key.
- Results come in this order: a title, alias or search column that equals the query; for an
  identifier, an alias or search column that starts with it; one that contains the query; related
  records. The first three keep the newest first.
- Related records are the first 50 by words and the first 50 by meaning, after the filters, merged
  by reciprocal rank fusion with k set to 60. A tie goes to the better rank by words.
- An identifier gets related records by words only, so an unknown hash finds nothing.
- The words of a query match in any combination. The search quotes each word, so punctuation in a
  query never fails the search.
- A record appears once, and only while its entity view shows it.
- `total` counts the literal matches and the related records together.
- A client can search only the kinds in the deployment's `mcp.kinds`. The index holds a kind only
  when its `searchField` is also in `mcp.fields`.

Index:

- One pass runs at start and then 30 seconds after the last pass ends. A failed pass logs its error,
  and the next one runs on time.
- A pass compares each record's ID and update time with the index, reads only the records that
  differ, and removes the records that are gone. It embeds a record only when its title or body
  changed.
- A pass changes nothing for a consumer that has no current version.
- A pass holds no store snapshot open while it embeds.
- The API serves searches while a pass runs, and never waits for the first pass.
- When `search.db` is missing, can't be opened or holds another encoder ID, the API builds it again.
- When a model file is missing or has the wrong SHA-256, the API refuses to start and names the
  `pepys search-model` command.

Encoder:

- A record's vector covers its title and the start of its body, 256 tokens in all, with HTML
  comments removed.
- The encoder embeds one text per run on 2 threads, because a q8 vector changes with its batch.
- The API loads the ONNX runtime only when the setting is present, and turns its telemetry off.

## Decisions

- **Search runs LEAF-IR on the server's own CPU, and merges words with meaning.**
  [0016](../../decisions/0016-hybrid-search-with-leaf-ir.md)
- **No enrichment service.** The owner cancelled it, and the model needs no service of its own.

## Designer's calls and assumptions

- **The API embeds and writes the index.** The API must load the model to embed each question, so a
  second process would load it twice. Writing each vector as a fact is turned down: LEAF-IR gives
  the same vector for the same text at no cost, so there is no answer to preserve.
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
  branch commit. It sees an empty answer, as it does today, and can search the title.
- **Related records are missing while the first pass runs.** It reaches an agent that searches in
  the minutes after the model first arrives or changes. It still gets every literal match.
- **A change shows up by meaning up to a minute late.** It reaches an agent that looks for a pull
  request opened seconds ago, whose title it can already match.
- **A search with no good answer still lists related records.** The agent sees `related` on each one
  and judges by the titles.
- **Everyone who installs `@pepys/api` downloads the ONNX runtime,** about 300 MB on disk, whether
  or not they use it. They see it in the install.

## Builder decides

- The names of internal functions and files.
- How the related records' position goes into the page key.
- The wording of each message and of the tool's description.

## Out of scope

- Other kinds of record. A kind joins when its presentation names a `searchField`.
- An approximate vector index. An exact scan of every pull request takes under 0.1 seconds.
