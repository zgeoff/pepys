# 0023: Contracts follow ports, strategies and champion-challenger

- Date: 2026-11-04
- Updated: 2026-11-05
- Decided by: the owner
- Status: decided

## Decision

- Give an outside system a port only when it has at least two adapters. Count test fakes as
  adapters.
- At deployment, the owner chooses one strategy for each step with competing implementations. Give
  each implementation a version hash.
- Record the champion for each consumer and enrichment job. Compare challengers with the champion on
  the same input and score them against owner-labelled data where available. Serve only the
  champion's output until promotion. For consumers, replay every fact the champion processed. For
  enrichment, allow sampling by buckets of hashed scope IDs.
- Use the deployment's promotion gate to decide from the evaluation report without a prompt. The
  default gate refuses a score below the threshold and promotes when no threshold is set. The owner
  can lower or remove the threshold without changing the version hash or rerunning model calls. The
  owner can supply a gate for each deployment.

## Why

- Write contracts first so coding agents make the same choices about external system outcomes,
  version identity and promotion.
- The default gate enforces the score threshold during unattended promotion.

## Rejected alternatives

| Option                                             | Why not                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| One provider interface for all outside systems     | It hides each system's transaction, cursor and durability guarantees.                           |
| A port for the Turso store                         | We use only Turso, so the port would have one adapter.                                          |
| Link extractors as competing strategies            | Run every extractor because each finds links the others miss.                                   |
| Automatically serve the newest enrichment version  | The owner could see its output before promotion and change the corrections used to score it.    |
| A bucket per message                               | One thread could span two job versions.                                                         |
| Live bucketed experiments for consumers or ranking | Consumer replay is exact and cheap. One owner runs too few queries for live ranking statistics. |
| Manual-only promotion                              | The gate can enforce the threshold unattended.                                                  |
