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

The version hash covers the module's hash, its pins and its manifest, so a changed manifest makes a
new version even when the compiled module stays the same. New facts change a version's rows and
offsets and leave its hash alone.

The host uses the build's version hash as a name and verifies the module bytes against the module
digest. The host refuses the build if it loads a different saved record under that name. The host
rejects an unsupported or invalid manifest and checks the consumer's tables, columns and primary
keys against the declarations before replay. Before deployment replay, the host checks for table
conflicts with the current versions of other consumers by following their current links. The host
refuses to replay if it finds a conflict.

## Replay and publication

`pepys up` starts an unfinished build again from the first record. The host runs builds of the same
version one at a time so one attempt cannot clear the database another is building. The host replays
the facts from the start if it has deleted the old database. It refuses to reuse the version if it
finds a version record it cannot read. To roll back, pass `--version` with a version recorded as
`previous`. When the requested version is already current, the host catches it up in place under the
consumer's writer lock and skips the swap.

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
A query can resolve one consumer before its swap and another after its swap. A
[change feed](../reads/change-feed.md) stream ends at the swap, and its reader starts again on the
new version.

Run `pepys preview` to compare rows without publishing. When the current link stays on one version,
the host reads that version's rows and offsets together and uses those offsets to limit replay into
a scratch database. When the host finds no published version, it compares against empty tables and
uses the observed tails to limit replay.

## Readers across a swap

After the host catches up and publishes a version, it deletes the databases of previous versions. It
keeps the facts, modules and manifests for rollback. On startup it also checks for old databases
after catching up the current version.

The API holds a shared lock on the version directory throughout each
[read](../reads/query-snapshots.md#version-selection-and-transaction). The host waits for readers,
writers and builds to release the old database before deleting it.

## Retire a consumer

Remove the consumer from the deployment and rebuild the manifest. Stop processes still using the
consumer. Set `PEPYS_CONSUMERS` to the rebuilt manifest and `PEPYS_STORE_DIR` to the existing store.
The host refuses to retire or purge a listed consumer or one still running, building or previewing.

1. Run `pepys retire <consumer>` to release its tables. The host moves the current version to
   `previous` and removes the current link. To restore the version, free any conflicting tables,
   list the original build again and run `pepys up <consumer>`.
2. Purging permanently deletes the recorded derived versions and prevents reuse of their hashes.
   When you no longer need rollback, run `pepys purge <consumer>`. You can replay the retained facts
   into a new version.

If either command stops midway, repeat it with the same store and manifest. If purge finds an
unfinished version, free any conflicting tables and list that build. Finish it with
`pepys up <consumer>`. Then remove the consumer from the deployment and retire it again.
