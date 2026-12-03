# Storage

- **Status:** partly built. Garage, the `facts` bucket and its daily backup run, as the cloud
  repository declares them. The blobs, lake, modules and snapshots buckets, and a key for each
  service, are not built.

pepys keeps all durable state in one S3-compatible object store, Garage, running on the owner's k3s
cluster on the geoff.cloud host. The log, the lake, consumer modules, store snapshots and
attachments each live in their own bucket. Every other component holds only caches and projections,
so recovery needs the buckets and the binaries. Garage runs as a single node at first and grows to
three nodes with three copies of each object as more machines join the owner's tailnet.

## Garage

Garage is written in Rust and built for small clusters on ordinary hardware, which suits one
person's machines. It runs on k3s from the Helm chart in the Garage repository, as a StatefulSet
with two volumes: a small one on SSD for its metadata database and a large one for the objects.
Metadata on SSD speeds up every read and write.

With one node, Garage keeps one copy of each object, so a failed disk loses the data that is not in
a backup. The owner's existing backups cover the server. Each backup of the facts, blobs and modules
buckets copies objects and never mirrors deletions, so a bug that deletes facts cannot delete the
backup copy on the next run. A second and third node join the cluster as more machines join the
tailnet, and at three nodes Garage keeps three copies and survives the loss of one node.

ZFS encrypts the `tank/cloud` datasets that hold the cluster's data, as the cloud repository's
[host doc](https://github.com/zgeoff/cloud/blob/main/docs/architecture/host/host.md) sets out. One
layer of encryption covers the buckets, the git mirrors and every other cache in the cluster.

## Buckets and keys

| Bucket    | Holds                                               | Writer             | Can it be rebuilt? |
| --------- | --------------------------------------------------- | ------------------ | ------------------ |
| facts     | the log, through s2-lite                            | s2-lite            | no                 |
| blobs     | attachments and raw messages, named by content hash | ingest, enrichment | no                 |
| lake      | Parquet copies of the facts                         | the compaction job | yes, from facts    |
| modules   | compiled consumer modules, named by content hash    | the host           | yes, from git      |
| snapshots | copies of the store's consumer files                | the host           | yes, by replay     |

Each service has its own access key, scoped to the buckets it uses. A bug in the compaction job can
then damage the lake and nothing else.

Old consumer modules stay in the modules bucket even though git can rebuild them, because every
store row records the hash of the consumer version that wrote it, and a removed module would leave
that version with no module.

## Blobs

A blob is any file a fact refers to: an email attachment, a raw email message, an image in a pull
request, or the plain text that enrichment extracts from a message. Ingest and enrichment store each
blob under the SHA-256 hash of its content, so the same file sent three times is stored once and a
read of a blob always returns the same bytes. That property lets consumers read blobs without
breaking replay.

Each writer writes the blob before it appends the fact that references it, so a fact never points at
a missing blob. The fact holds a reference with the hash, the file name, the media type and the
size. Ingest takes every attachment up to a size limit, because a source can delete a file later and
Gmail serves attachments only while the message exists.

Deleted email stays in the blobs bucket, because pepys keeps tombstones and never deletes facts. A
real purge, if one is ever needed, removes the blob, since blobs live outside the log.

## Local disks

The host's working copies of the store, the git mirrors that enrichment keeps, and model weights
live on local disk. Each one is a cache: the store rebuilds from snapshots and the log, the mirrors
clone again, and the weights download again.
