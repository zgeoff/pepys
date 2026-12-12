# 0015: Enrichment runs in TypeScript and calls hosted models

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Run enrichment as a TypeScript service on Bun. Read diffs through the Git CLI and parse MIME with an
npm parser. Use hosted Jev to choose labels and judge pairs. Use Claude over MCP for agent work.
Write every enrichment result to the fact log so pepys can reuse it during replay. Use hosted
services for all language models in pepys.

See how [the host replays facts](../architecture/overview.md#delivery-and-replay).

## Why

- A faster runtime saves little time because enrichment spends most of its time waiting on outside
  systems.
- We use Jev to choose labels and judge pairs because it returns the typed choice and probability we
  need.
- We self-host software products and use hosted model APIs as an exception.

## Rejected alternatives

| Option                         | Why not                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------ |
| Enrichment in Rust             | We would take longer to change prompts and rules in Rust.                      |
| Local language models          | The owner could not afford the hardware (2026-10).                             |
| Diff hunks from the GitHub API | GitHub limited requests, truncated large diffs and lacked Git blame (2026-10). |
