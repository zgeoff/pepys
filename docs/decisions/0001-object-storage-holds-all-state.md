# 0001: Object storage holds all durable state

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

pepys stores all durable state in one S3-compatible object store, Garage, on the owner's k3s server.
Every other component keeps only caches and projections that pepys can rebuild from Garage.

## Why

- To recover pepys, the owner restores durable state from only one store.
- The owner chose Garage because it is written in Rust and designed for small clusters on ordinary
  hardware. In October 2026, the owner could expand Garage from one node to three without migrating
  data.

## Rejected alternatives

| Option                                | Why not                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------ |
| A single copy in a folder on one disk | The owner could not add copies and would lose all data if the disk failed.     |
| SeaweedFS                             | The owner would run a larger system than a personal deployment needs.          |
| An object store written for pepys     | The owner could deploy Garage on k3s in October 2026 without building a store. |
| A hosted object store                 | The owner wants to run pepys on infrastructure they operate.                   |
