# 0004: Events first, observations as the fallback

- Date: 2026-10-22
- Decided by: the owner
- Status: decided

## Decision

For objects with a history API, pepys records changes from webhooks and history APIs as events.
pepys polls for an object's full state only when the source's history doesn't go back far enough
to fill a gap in the object's events. If the poll shows a change, pepys records the full state as an
observation.

For objects without a history API, pepys uses only observations of current state.

Consumers use both events and observations. In entity history, pepys records whether each transition
came from an event or an observation.

See how [ingest handles pushes and pulls](../architecture/facts/source-sync.md).

## Why

- To give the owner an exact status history, pepys needs an event for each change.
- pepys can recover events after short outages through webhook redelivery and history APIs.
- Without a history API, pepys can show an object's state only from observations.

## Rejected alternatives

| Option                              | Why not                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Snapshot polling as the main input  | pepys would miss intermediate states between polls and have to infer status history.                                           |
| Webhooks alone                      | pepys could permanently miss changes during an outage because GitHub does not automatically retry failed deliveries (2026-10). |
