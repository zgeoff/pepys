# Enrichment

- **Status:** The service is unbuilt. `@pepys/enrichment` has a runner for sampled label evaluation.

Enrichment jobs call git, a MIME parser, a model API or an embedding model outside the projection
process. Run enrichment as a TypeScript service on Bun because the service spends its time waiting
on git, disks and networks. Enrichment writes every result to the log as a fact, so a replay reads
the stored result and skips the outside call. Leave writes to the store to consumers, which project
each result from its fact into their files. Keep enrichment's fact-ID lookup file and blobs outside
the store.

```mermaid
flowchart LR
  feed[change feed] --> trigger[trigger rule]
  trigger --> hash[input hash]
  hash --> seen{fact ID exists?}
  seen -- yes --> skip[skip]
  seen -- no --> run[run the job]
  run --> fact[write the fact]
```

## The write-back pattern

A projection must produce the same rows on every replay. Keep outside calls out of projections
because a model can answer differently on each call. Git also needs a mirror, and each model call
costs money. Have enrichment make the call once and write the answer as a fact for a consumer to
project. The answer is permanent in that fact. A new job version writes its answer as a new fact.

```ts
// Enrichment scheduler passes a job and version to the runner.
type Job = { name: string; trigger: TriggerRule };
type JobVersion = {
  hash: string;
  modelHash?: string;
  promptHash?: string;
  grammarHash?: string;
  buckets: number[]; // outside the version hash
  threshold?: number; // outside the version hash
};
```

- Derive the result fact ID from the job name, version hash, and input hash.
- Skip a job when enrichment's Turso file holds its result fact ID.
- Write the job output as the fact payload and use the input fact's source time for `at`.

## Jobs

| Job            | Trigger                         | Writes                                      |
| -------------- | ------------------------------- | ------------------------------------------- |
| git diff       | each push                       | the diff hunks per file                     |
| git blame      | each merged pull request        | the commits that wrote the lines it changed |
| mail text      | each new message                | the plain text, as a blob and a fact        |
| mail label     | each extracted mail text        | one label and its probability, from Jev     |
| link judgement | each candidate pair from search | related, unrelated or unclear, from Jev     |
| embedding      | each extracted text             | one vector, from LEAF-IR                    |

### Git

Keep a bare mirror of every repository that has a repository entity and fetch it on each push fact.
Run the `git` CLI through Bun's shell. Use the mirror to get complete diffs without a rate limit and
to run blame, which the GitHub API does not offer.

For every merged pull request, run blame at the parent commit on removed or changed lines in the
files the pull request touched. Skip new lines because they have no earlier author. Extend the pull
request consumer to publish each row's merge commit SHA as an alias so enrichment can map commits to
pull requests. That mapping holds for squash merges. If a mirrored repository uses merge commits or
rebases, join on each pull request's commit list.

### Mail text

The mail text job parses each raw MIME message with `postal-mime` and writes the plain text as a
blob plus a fact. Every later mail job reads that text. `postal-mime` returns no text for a message
with no text part, so the job converts that message's HTML with `html-to-text`. If the job still
gets no text, write a fact to flag the message and skip all later mail jobs for it. The
[MIME spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/mime-parsers/README.md)
compared the parsers on an invented corpus.

### Models

Use Jev's API for high-volume jobs that choose from a fixed set, such as labelling email or judging
candidate pairs. Jev returns one of the caller's choices with a calibrated probability. Propose each
candidate pair in code and send it to Jev only for judgement.

For each input, send all candidate pairs to Jev in one call. Ask one question per pair, with
related, unrelated and unclear as the choices, so the input can link to more than one candidate. A
single question over the candidate set returns at most one winner.

Write a link of type `relates_to` for a related pair. For an unclear pair, keep only the judgement
row. When scoring a link judgement version in a preview, count a manual link on a judged pair as
agreement and a retraction as disagreement.

Jev receives extracted email text, including text from third-party senders. TypeSafe, which runs
Jev, never trains a model on that text. Under its terms, TypeSafe can keep telemetry about each
call, including labels, forever. TypeSafe states no retention period in the terms. The
[Jev spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/jev-terms/README.md)
quotes the terms.

For agent work such as briefs and reply drafts, use Claude on the owner's subscription to read the
graph over MCP. Keep this work outside enrichment. When an agent's output must become a fact, use
the same write-back pattern.

pepys runs no local language model. Run the LEAF-IR embedding model locally because it is small
enough to run on the CPU. Use LEAF-IR's fp32 weights through `@huggingface/transformers`. Send one
text per call and truncate text at the model's 512-token limit. The q8 weights run faster and
produce vectors that vary with the batch, as the
[LEAF-IR spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/leaf-ir-bun/README.md)
measured.

## Job versions

Record the hashes of the model, the prompt, the grammar and the input in each model fact. Keep
prompts, label sets and trigger rules in versioned data files so changing any of them creates a new
job version without a rebuild. Keep the version files in `@pepys/deployment` because label sets and
prompts are personal to the owner. Define their schema in `@pepys/enrichment`. Consumers read only
the facts of the job's champion version. Keep the facts of other versions for comparison.

Run `pepys preview enrich <job>` to try a new version as a challenger on the scopes in its buckets
and see which labels change. If the deployment's promotion gate accepts the challenger, run
`pepys up enrich <job>` to run the challenger on the remaining scopes before promoting it. Use label
corrections from the API as the test set. The API writes those corrections as facts. The preview
reports how often the new version agrees with the corrections. For challengers and sampling buckets,
see the
[champion and challenger decision](../../decisions/0023-ports-strategies-champion-challenger.md).
