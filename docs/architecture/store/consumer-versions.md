# Consumer versions

To publish a different consumer version, the host catches it up in a separate database. Readers keep using the published database while the host catches up its replacement. Each swap publishes one consumer by replacing its current link. A store reader call that has resolved the old link keeps using that path while later calls can open the replacement.

```mermaid
flowchart LR
    Build[Build] -->|Module and manifest| Replay[Replay into a separate database]
    Log[Fact log] --> Replay
    Replay -->|Final catch-up and checkpoint| Publish[Host records the swap]
    Publish -->|Atomic replacement| Link[Current link]
    Link -->|Resolve for this call| Query[Store reader selects a database]
```

A consumer version pairs the compiled program with its manifest, which tells the host what the program reads and what it owns. The current link is the filesystem link that readers follow to select a version's database.

See [projections](./projections.md) for what the host commits with each batch and [query snapshots](../reads/query-snapshots.md) for how a query reads the databases it selects.

## Version identity

`pepys build` hashes the compiled WebAssembly bytes, then hashes that module digest together with the manifest and the pins, a map of names to hashes that the build currently leaves empty. The build sorts object keys before JSON serialization, keeps array order and hashes the JSON with SHA-256. A change to a declared index or link type can therefore give the same module bytes a different version. A plug-in setting can change the version through the compiled bytes. The database's rows and offsets advance under the same version hash.

The host uses the build's version hash as a name and verifies the module bytes against their own digest. The host refuses the build if it loads a different saved record under that name. The host rejects an unsupported or invalid manifest and checks the consumer's tables, columns and primary keys against the declarations before replay. Before deployment replay, the host checks candidate tables against the versions linked as current for other consumers and refuses conflicts it finds.

## Replay and publication

`pepys up` starts an unfinished build again from the first record. The host serializes builds of the same version so one attempt cannot clear the database another is building. The host resumes a previous version from its retained database's committed offsets and refuses reuse if it finds a version record it cannot read. The explicit rollback flag `--version` accepts a version recorded as `previous`. When the listed version is already current, the host catches it up in place under the consumer's writer lock and skips the swap.

The host reads toward a separately sampled tail for each stream and repeats until a pass applies zero records. Keep the final catch-up under the same consumer writer lock that the live writer uses. The first catch-up lets the live writer continue, and the final catch-up runs while that writer is paused. Ingest can still append facts, so catch-up is measured against the observed tails. The live writer checks which version is current on its next pass and continues from that database's offsets.

The host checkpoints the candidate before recording the promotion and any demotion in one transaction. It then atomically replaces the current link. If the host stops between those writes, the next reconciliation under the writer lock uses the recorded current version to repair the missing or stale link. Keep the scope of the swap to one consumer. A deployment can publish some consumers before a later one fails, and a query can resolve different consumers on different sides of their swaps.

The owner can use `pepys preview` to compare rows without publishing. When the current link stays on one version, the host reads that version's rows and offsets together and uses those offsets to limit replay into a scratch database. When the host finds no published version, it compares against empty tables and uses the observed tails to limit replay.

## Readers across a swap

Resolve the current link before attaching a database and keep the resolved path for the store reader call. This lets another call open the replacement while the first still reads the version it selected. When the reader sees a different path for a consumer, it retires the old read-only handle and closes it during call cleanup once no calls hold it. Keep the old database available across the swap so an earlier path resolution can still open it and the host can catch it up again on rollback.
