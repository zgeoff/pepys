# Consumer versions

To publish a different consumer version, the host catches it up in a separate database. Readers keep
using the published database during catch-up. The host publishes one consumer per swap by replacing
its current link.

```mermaid
flowchart LR
    Build[Build] -->|Module and manifest| Replay[Replay into a separate database]
    Log[Fact log] --> Replay
    Replay -->|Final catch-up and checkpoint| Publish[Host records the swap]
    Publish -->|Atomic replacement| Link[Current link]
    Link -->|Resolve for this call| Query[Store reader selects a database]
```

A consumer version pairs the compiled program with its manifest. The host looks in the manifest to
see what the program reads and what it owns. The current link is the filesystem link that readers
follow to select a version's database.

See [projections](./projections.md) for what the host commits with each batch and
[query snapshots](../reads/query-snapshots.md) for how a query reads the databases it selects.

## Version identity

Changing the manifest can produce a new consumer version even when the compiled module stays the
same. The host updates rows and offsets under the same version hash.

The host uses the build's version hash as a name and verifies the module bytes against the module
digest. The host refuses the build if it loads a different saved record under that name. The host
rejects an unsupported or invalid manifest and checks the consumer's tables, columns and primary
keys against the declarations before replay. Before deployment replay, the host checks for table
conflicts with the current versions of other consumers by following their current links. The host
refuses to replay if it finds a conflict.

## Replay and publication

`pepys up` starts an unfinished build again from the first record. The host runs builds of the same
version one at a time so one attempt cannot clear the database another is building. The host resumes
a previous version from the committed offsets in its retained database. It refuses to reuse the
version if it finds a version record it cannot read. To roll back, pass `--version` with a version
recorded as `previous`. When the requested version is already current, the host catches it up in
place under the consumer's writer lock and skips the swap.

The host samples each stream's tail separately and reads toward those tails. It repeats until a pass
applies zero records. Keep the final catch-up under the same consumer writer lock that the live
writer uses. The live writer can continue during the first catch-up and pauses during the final
catch-up. Ingest can still append facts, so the host measures catch-up against the tails it sampled.
The live writer checks which version is current on its next pass and continues from that database's
offsets.

The host checkpoints the candidate before recording the promotion and any demotion in one
transaction. It then atomically replaces the current link. If the host stops after the transaction
and before replacing the link, it repairs the missing or stale link the next time it reconciles
under the writer lock. It uses the recorded current version for the repair. Publish only one
consumer in each swap. The host can publish some consumers in a deployment before a later one fails.
A query can resolve one consumer before its swap and another after its swap.

Run `pepys preview` to compare rows without publishing. When the current link stays on one version,
the host reads that version's rows and offsets together and uses those offsets to limit replay into
a scratch database. When the host finds no published version, it compares against empty tables and
uses the observed tails to limit replay.

## Readers across a swap

Keep the old database available for
[active reads](../reads/query-snapshots.md#version-selection-and-transaction) and rollback.
