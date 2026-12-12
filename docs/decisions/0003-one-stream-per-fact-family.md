# 0003: One stream per fact family

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

Use one stream per fact family. Put all the facts that an entity consumer projects in the same
stream. Use one separate stream for all poller cursors and another for all manual facts.

## Why

- Each entity consumer can replay its one input stream independently.
- You can reconstruct an entity's history from its facts in a shared stream.
- After a crash, a poller can resume from its saved cursor. Each consumer applies a fact only once,
  even when the poller sends it again.

## Rejected alternatives

| Option                                                   | Why not                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| One stream per source                                    | Every consumer for a source would read all of that source's facts.                                  |
| One stream per entity                                    | Consumers would have to discover and follow another stream for every new entity.                    |
| Resume each poller from the last record of a fact stream | One poller can write to several streams. A backfill and a live poller can write to the same stream. |

See [Fact log](../architecture/facts/fact-log.md).
