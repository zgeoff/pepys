# 0002: s2-lite runs the log

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Run the fact log on s2-lite and keep its streams in the facts bucket. Acknowledge each append only
after the fact is durable in that bucket.

Restrict access to the log with a k3s NetworkPolicy. Copy all facts to the lake through
[daily Parquet exports](./0019-plain-parquet-lake.md).

## Why

- The maintainers can meet the
  [requirement to keep durable state in object storage](./0001-object-storage-holds-all-state.md)
  with s2-lite, an existing log engine.
- s2-lite lacks built-in access control (2026-10).
- Maintainers can replay the history in a replacement log engine without losing facts. They can use
  the full export in the lake and the fact envelope that pepys owns. That option reduces the risk of
  relying on s2-lite, a young project as of October 2026.

## Rejected alternatives

| Option               | Why not                                                               |
| -------------------- | --------------------------------------------------------------------- |
| NATS JetStream       | It keeps the log on local disk, outside the facts bucket (2026-10).   |
| Fluvio               | It keeps the log on local disk and has a smaller community (2026-10). |
| JSON Lines in Garage | The pepys team would have to maintain its own log engine.             |
| A Postgres table     | The owner excludes Postgres from the pepys stack.                     |
