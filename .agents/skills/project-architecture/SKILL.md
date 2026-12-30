---
name: project-architecture
description:
  "pepys's departures from the shared architecture skill: the CLI's two edges into services, package
  edges held in import-zones and not in turbo tags, the Turso client in three packages, the API's
  own search index, the host's store writes with no port, the two SQLite engines, Kysely in plug-in
  code, the ports the kit declares, services that a deployment in another repo starts, and the
  host's reads of TypeScript case files. Load it beside architecture whenever you load that skill in
  pepys."
metadata:
  kind: rule-set
---

# pepys architecture

## Departures

Each bullet replaces a rule in the shared `architecture` skill. Find the edges and the confined
libraries in the `zgeoff/import-zones` entry of [`.oxlintrc.json`](../../../.oxlintrc.json), each
with its reason. `bun run lint` runs them.

- Let `apps/cli` import `@pepys/api` and `@pepys/ingest`, and no other app or service. This replaces
  "never on another app or service" in the "Dependency edges" section. `pepys start` runs ingest and
  the API inside its own process. The `cli-starts-services` edge refuses every other app or service.
- Write the edges between packages in `zgeoff/import-zones`, and give the turbo tags no rules. This
  replaces "list the allowed edges between packages in `turbo boundaries`" in "Dependency edges".
  turbo applies a tag rule to every package a package reaches, and counts dev dependencies. Every
  package reaches the root package, which depends on workspace packages for the scripts in
  `scripts/`, so every package reaches every tag. Still tag each new package in a `turbo.json`
  beside its `package.json`: `app`, `service`, `module`, `adapter`, `lib` or `testing`, after its
  folder. Tag a test fixture package `testing` wherever it sits, as with the e2e lane's
  `logbook-plugin` in `apps/cli/e2e/fixtures/`. `bun run boundaries` refuses an import that leaves
  its package or names an undeclared dependency.
- Open Turso files with `@tursodatabase/database` in three packages: `adapters/store-turso`, the
  API's read-only store reader in `services/api`, and the test store in `testing/testing`. This
  replaces "confine each outside client library to the one package that wraps it". The API's reader
  opens the store's files read-only, its [search index](../../../docs/architecture/reads/search.md)
  writes `search.db` beside them, and the test store builds its database in memory. The `turso`
  entry of import-zones refuses the client anywhere else.
- Let the Rust host write the store with no port around Turso. This replaces "reach every outside
  system through a port" in "Ports and adapters" for the writes. Add no store port, because it would
  have one adapter
  ([decision 0023](../../../docs/decisions/0023-ports-strategies-champion-challenger.md)). Keep the
  files that [decision 0009](../../../docs/decisions/0009-turso-store.md) sets: one per consumer,
  plus `host.db`. TypeScript reads the store through `StoreReader`, a port with a Turso adapter in
  the API and an in-memory one in the testing package.
- Run two SQLite engines in the API: Turso for the store, and `bun:sqlite` for the OAuth server's
  database, plus `search.db` through Turso. This replaces "keep each service's state in one
  database" in "Data and state". The store belongs to the host. The API owns `search.db`, which it
  can build again from the store, and the OAuth database, which
  [decision 0025](../../../docs/decisions/0025-own-oauth-server-with-passkey.md) adds.
- Write a plug-in's store queries with Kysely in the plug-in's own package under `modules/`. This
  replaces "confine each outside client library" for Kysely. Query authors get one typed query tool,
  with types derived from the consumer declarations
  ([decision 0010](../../../docs/decisions/0010-kysely-for-api-queries.md)).
- Declare `StoreReader`, `SenderProof` and `PullContext` in `@pepys/kit`. This replaces "declare a
  port in the module that calls it, never in a shared lib". A plug-in in another repo implements or
  calls them, and the kit is the one package every plug-in depends on.
- Export `serveIngest` and `serveAPI` from the published `@pepys/ingest` and `@pepys/api`, and let a
  deployment, in this repo or another, call them. This replaces "build every real adapter in one
  composition root" in "Assembly". A deployment picks its own plug-ins, so it starts the services
  itself. `bun run test:e2e:outside` starts one from outside the repo.
- Read the TypeScript packages' JSON case files from the Rust host with `include_str!`, across the
  package line. This replaces "import another package only through an entry its `exports` lists" in
  "Layout". Each case file is the one golden fixture that both languages test against. The
  `paths-changed` job in [`pr.yml`](../../../.github/workflows/pr.yml) lists each case file, so a
  change to one runs the Rust job.
