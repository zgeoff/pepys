# Versions

[The host](./host.md) keeps each consumer's rows in versions. This doc covers what a version is and
how the host makes one current.

```mermaid
stateDiagram-v2
  [*] --> building
  building --> current
  current --> previous
  previous --> current
  previous --> removed
```

A version is one build of a consumer, named by the hash in its `consumers.json` entry. The commands
move a version along the edges above. The host takes the hash as a name and never computes it.
`host.db` records each version's state, and wins when it disagrees with the `current` link. Its
state table also allows `previewed`, but no command moves a version into it.

During a swap or a run, the host repairs the `current` link from `host.db`. Each time it opens a
version, whether the current one or one that `up` just wrote, it checks that the SHA-256 of
`module.wasm` equals the entry's `module` digest. Before it reads a fact, it then runs the
manifest's SQL on the file and checks the file's tables against the manifest's columns.

`up` then runs in this order:

1. It checks that no other consumer's current version owns one of its tables. It also checks that
   any `version.json` in the version folder holds the same entry, so one name never covers two
   builds.
2. It takes the build lock of the version, so two `up` runs of one version, such as `run --up` and
   `up` in two shells, never build it at once.
3. It writes `module.wasm` and `version.json` to the version folder, and opens the new file.
4. It replays the log into the new file, beside the live version.
5. It takes the consumer's writer lock, applies the facts that arrived during the replay, and
   checkpoints the new file's WAL.
6. It records the swap in `host.db`, then writes the new link as `current.tmp` and renames it over
   `current`.

The host swaps a link and never renames a database file: SQLite finds a file's WAL files by its
path, so a renamed file can pick up a stale WAL. After a crash between the two writes of step 6,
`current` points at the old version and `host.db` records the new one, and the next command repairs
the link.

When the version is already current, `up` only applies the new facts. When `up` finds an unfinished
build, it deletes the build and starts again from the start of the log. The old version's folder
stays on disk. `up <consumer> --version <version>` applies the facts that arrived since that version
was current, from its own offsets, and swaps the version back in.

`preview` replays the listed version into `preview-<pid>/`, up to the current version's offsets, or
through the whole log when no version is current. It prints the JSON row diff and deletes the
folder. Both versions have then read the same facts, so the diff shows only what the new code
changes.

## Retire a consumer

Remove the consumer from the deployment, rebuild `consumers.json` and stop any process still using
that consumer. Point `PEPYS_CONSUMERS` at the new manifest and `PEPYS_STORE_DIR` at the existing
store. Use the [host binary](./host.md#commands-and-the-store-folder) for both commands below.

1. Run `pepys retire <consumer>`. Expect `retired`. The host moves the current version to `previous`
   in `host.db` and removes the `current` link. Another consumer can now claim the tables. To undo
   retirement, release any conflicting tables, list the consumer again and run `pepys up <consumer>`
   with the original build.
2. Once you no longer need rollback, run `pepys purge <consumer>`. Expect `purged` and a count. You
   permanently lose the recorded versions' derived databases, modules and build locks. The host
   marks each version `removed` before deleting its files. You cannot deploy that hash again. You
   keep the fact streams and backups, so you can replay the facts into a new version.

If either command stops midway, repeat it with the same store and manifest. The host refuses a
listed consumer or one still running, building or previewing. Stop the old process before retrying.
If a version never finished building, free any conflicting tables, list that build and run
`pepys up <consumer>` to finish it. Remove the consumer from the manifest and retire it again.
