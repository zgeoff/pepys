---
name: project-architecture
description:
  "pepys's departures from the shared architecture skill: the CLI's two edges into services, package
  edges held in import-zones and not in turbo tags, the store with no port, the two SQLite engines,
  Kysely in plug-in code, the ports the kit declares, services that a deployment in another repo
  starts, and the host's reads of TypeScript case files. Load it beside architecture before you add
  a package, an edge between packages, an outside client library or a port in pepys."
metadata:
  kind: rule-set
---

# pepys architecture

## Departures

Each bullet replaces a rule in the shared `architecture` skill. Find the edges and the confined
libraries in the `zgeoff/import-zones` entry of [`.oxlintrc.json`](../../../.oxlintrc.json), each
with its reason.

- Let `apps/cli` import `@pepys/api` and `@pepys/ingest`, and no other app or service. This replaces
  "never on another app or service" in the "Dependency edges" section. `pepys start` runs ingest and
  the API inside its own process. The `cli-starts-services` edge refuses every other app or service.
- Write the edges between packages in `zgeoff/import-zones`, and give the turbo tags no rules. This
  replaces "list the allowed edges between packages in `turbo boundaries`" in "Dependency edges".
  turbo applies a tag rule to every package a package reaches, and counts dev dependencies. Every
  package reaches the root package, which depends on workspace packages for the scripts in
  `scripts/`, so every package reaches every tag. Still tag each new package in a `turbo.json`
  beside its `package.json`: `app`, `service`, `module`, `adapter`, `lib` or `testing`, after its
  folder. `bun run boundaries` refuses an import that leaves its package or names an undeclared
  dependency.
- Open the store's Turso files with `@tursodatabase/database` in three packages:
  `adapters/store-turso`, the API's read-only store reader in `services/api`, and the test store in
  `testing/testing`. This replaces "confine each outside client library to the one package that
  wraps it". The `turso` entry of import-zones refuses it anywhere else.
- Reach the store with no port. This replaces "reach every outside system through a port" in "Ports
  and adapters". The Rust host writes the store, one Turso file per consumer plus `host.db`, and the
  TypeScript side only reads it.
  [Decision 0023](../../../docs/decisions/0023-ports-strategies-champion-challenger.md) rejects a
  port that would have one adapter, and [decision 0009](../../../docs/decisions/0009-turso-store.md)
  sets the file layout.
- Run two SQLite engines in the API: Turso for the store, and `bun:sqlite` for the OAuth server's
  database. This replaces "keep each service's state in one database" in "Data and state". The store
  belongs to the host, and the API owns only the OAuth database, which
  [decision 0025](../../../docs/decisions/0025-own-oauth-server-with-passkey.md) adds.
- Write a plug-in's store queries with Kysely in the plug-in's own package under `modules/`. This
  replaces "confine each outside client library" for Kysely.
  [Decision 0010](../../../docs/decisions/0010-kysely-for-api-queries.md) gives query authors one
  typed query tool, with types derived from the consumer declarations.
- Declare `StoreReader`, `SenderProof` and `PullContext` in `@pepys/kit`. This replaces "declare a
  port in the module that calls it, never in a shared lib". A plug-in in another repo implements or
  calls them, and the kit is the one package every plug-in depends on.
- Export `serveIngest` and `serveAPI` from the published `@pepys/ingest` and `@pepys/api`, and let a
  deployment, in this repo or another, call them. This replaces "build every real adapter in one
  composition root" in "Assembly". A deployment picks its own plug-ins, so it starts the services
  itself. `bun run test:e2e:outside` starts one from outside the repo.
- Export `init` and `update` wrappers from each consumer file, as the `project-code-style` skill
  says. scriptc, which compiles each consumer, sets that shape.
- Read the TypeScript packages' JSON case files from the Rust host with `include_str!`, across the
  package line. This replaces "import another package only through an entry its `exports` lists" in
  "Layout". Each case file is the one golden fixture that both languages test against. The
  `paths-changed` job in [`pr.yml`](../../../.github/workflows/pr.yml) lists each case file, so a
  change to one runs the Rust job.
