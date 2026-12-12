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

Start with the [job definition](../../../packages/enrichment/src/jobs/job-definition.ts).

A projection must produce the same rows on every replay. Keep outside calls out of projections
because a model can answer differently on each call. Git also needs a mirror, and each model call
costs money. Have enrichment make the call once and write the answer as a fact for a consumer to
project. The answer is permanent in that fact. A new job version writes its answer as a new fact.

```ts
// Extend the current JobVersion. Keep scoreThreshold and buckets outside the version hash.
type ScheduledJobVersion = JobVersion & {
  modelHash?: string;
  promptHash?: string;
  grammarHash?: string;
  buckets: number[];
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

- Keep a bare mirror for each repository entity and fetch it on each push fact.
- Run the `git` CLI through Bun's shell for complete diffs and blame.
- For each merged pull request, blame its removed or changed lines at the parent commit.
- Publish the merge commit SHA as an alias for squash merges. For merge commits and rebases, join on the pull request's commit list.

### Mail text

- Parse each MIME message with `postal-mime`. If the parser returns no text, convert the message's HTML with `html-to-text`.
- Write plain text as a blob and a fact for later mail jobs.
- If the message still has no text, write a fact to flag it and skip its later mail jobs.

The
[MIME spike](https://github.com/zgeoff/pepys/blob/894eb4e7f9bf702d77d797475ab45ddef47b37c4/research/mime-parsers/README.md)
compared the parsers on an invented corpus.

### Models

Use Jev's API for high-volume jobs that choose from a fixed set, such as labelling email or judging
candidate pairs. Jev returns one of the caller's choices with a calibrated probability. Propose each
candidate pair in code and send it to Jev only for judgement.

- Send all candidate pairs for an input in one call. For each pair, ask Jev to choose related, unrelated or unclear.
- Write a `relates_to` link for a related pair.
- For an unclear pair, keep only the judgement row.
- In a preview, count a manual link on a judged pair as agreement and a retraction as disagreement.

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

- Record the model, prompt, grammar and input hashes in each model fact.
- Create a new job version when its prompt, label set or trigger rules change.
- Keep version files in `@pepys/deployment` and their schema in `@pepys/enrichment`.
- Project facts from the champion version only. Keep facts from other versions for comparison.
- Run `pepys preview enrich <job>` to try the challenger on its sample buckets. Report which labels change and how often the challenger agrees with label correction facts.
- When the promotion gate accepts the challenger, run `pepys up enrich <job>` to process the remaining scopes before promoting the challenger.

See the [champion and challenger decision](../../decisions/0023-ports-strategies-champion-challenger.md).
