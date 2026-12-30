# Search

`pepys_search` answers with the records that hold the query as written, and then with the records
that are near it in words or in meaning. The API works out the meaning itself. It runs a small
embedding model on the CPU, and keeps a vector for each record it may search in a Turso file,
`search.db`, in the store folder. The file is built only from the store, so the API can build it
again at any time.

```mermaid
flowchart LR
  store[(Consumer stores)] --> pass[Index pass in the API]
  pass --> encoder[Embedding model]
  encoder --> index[(search.db)]
  agent[Agent] --> search[pepys_search]
  store -->|literal matches| search
  index -->|nearest in words and meaning| search
```

A literal match is a record whose title, alias or search column holds the query. A similar record is
one that the index ranks near the query. Each result says which it is, as `match: 'text'` or
`match: 'similar'`. The model is LEAF-IR
([decision 0016](../../decisions/0016-hybrid-search-with-leaf-ir.md)). The
[deploy runbook](../../runbooks/deploying.md#turn-on-search-by-meaning) owns how to turn the similar
records on.

## Order of the results

Literal matches come first, so an agent that holds a commit hash or a ticket key gets the record it
names. A record that equals the query leads. Next, for an identifier, comes a record whose alias or
search column starts with it, so a short commit hash finds its change before a newer title that
quotes it. An identifier is a query of one word that holds a digit. The records that contain the
query follow. Each of these groups lists its newest record first.

The similar records follow, from two lists: the first 50 by words and the first 50 by meaning, each
taken from the records that pass the filters. Reciprocal rank fusion merges them, and counts a rank
by meaning three times a rank by words, because an equal merge found fewer of the records on
searches reworded to share no words with the title. An identifier gets similar records by words
only, so an unknown hash finds nothing. A query's words are matched as whole phrases, so
`acme/api#412` never matches on `api` alone.

A record is shown only while its entity view shows it, with the title in that view. A search whose
index or model fails answers with an error, exact matches included, because an answer without the
similar records would look complete.

## What the index holds

The index holds a kind when its presentation names a `searchField`, and the deployment lists the
kind in `mcp.kinds` and the field in `mcp.fields`. A client can't search what it may not read. When
the API starts, it first drops the text of a kind that left either list, or whose `searchField`
changed.

A pass runs when the API starts, and the next one a short wait after the last one ends. Searches go
on while a pass runs. The first pass after a start, and the first after a consumer's version
changes, reads every record, which picks up a change in how a consumer or a presentation reads the
text. Any other pass reads only the records whose update time changed. A pass embeds a record again
only when its title or body changed. A pass reads 50 records at a time, in a store call of its own,
because the stored payloads don't fit in memory together, and a lock on a consumer file must not be
held during the embedding. A consumer with no current version keeps what the index holds of it.

The API builds `search.db` again when it is missing, can't be read as an index, or was made by
another model or another rule for a record's vector. If a lock or a permission stops the API from
opening the file, the API doesn't start, because a new file would not fix that.

A record gets one vector, for its title and the start of its body. A vector for each part of a body
found no more and cost nine times the space.

## The model

The API loads the ONNX runtime only when search by meaning is on, so a deployment without it needs
no native library. The model's files are pinned by SHA-256, and the API refuses to start on others.
The model embeds one text per run, because its quantized weights give a text a different vector in a
batch with others.
