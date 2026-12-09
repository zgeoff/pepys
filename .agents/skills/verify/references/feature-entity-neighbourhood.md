# entity-neighbourhood

Every source's facts become entities, and a source can link its entities to another source's. A tool
reads one entity by its ID or an alias with `get_entity`, and walks the links around it with
`neighbourhood`, across the sources.

## Sub-features

- get_entity: reads one entity by its entity ID, or by an alias such as `acme/harbour#31`, and gives
  its title, actor and the row it came from.
- neighbourhood: lists the entities one link away from an entity, in both directions, with each link
  and its direction. A link that points at the entity you asked about shows `incoming`.
- links from another source: the logbook plug-in, a source from outside pepys, records voyages from
  a signed fact batch. Its consumer writes a `logbook_voyage_cites` link from a voyage to each pull
  request the voyage cites.
- unresolved and skipped: `neighbourhood` names each link end it can't find, and each consumer it
  skipped. Can't be driven: every consumer of the local run is current, and every link the run can
  write has both ends.

## How a user reaches it

- A tool or an agent calls `get_entity` and `neighbourhood` through `/rpc`, or as MCP tools.
- A source outside pepys posts a signed fact batch to ingest, as `send-voyage` does.

## How to drive it

```wringer
bun verify action send-webhook --event opened --number 47 --title 'Chart the north channel' --at 2026-10-04T08:00:00Z
bun verify action send-voyage --voyage v-47 --title 'Sounding the north channel' --cites 47 --at 2026-10-05T07:00:00Z
bun verify caught-up
bun verify query entity --id 'acme/harbour#47'
bun verify query neighbourhood --id github:pull_request:1874433056
```

- Read the pull request's neighbourhood before `send-voyage` and again after it, to show the voyage
  made the link.
- Walk from the voyage too, `--id logbook:voyage:v-47`, to see the same link from its other end.

## Gotchas

- `query neighbourhood` refuses an alias. Pass the entity ID, which `query entity` gives.
