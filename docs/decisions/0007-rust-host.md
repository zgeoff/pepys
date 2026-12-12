# 0007: Use Rust for the host and TypeScript for ingest, enrichment, and the API

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Use Rust for the consumer host. Use TypeScript on Bun for ingest, enrichment, and the API.

Follow [facts from ingest to queries](../architecture/overview.md).

## Why

- Use Rust to run consumers quickly as the host processes facts.
- Ingest, enrichment, and the API spend much of their time waiting on the network. The owner can
  change them often in TypeScript and reuse the same lint rules, tests, and tooling.

## Rejected alternatives

| Option             | Why not                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| A TypeScript host  | The host runs consumers faster in Rust and calls Wasmtime's native API directly.                        |
| Enrichment in Rust | Enrichment spends most of its time waiting on Git, disks, and networks. Prompts and rules change often. |
