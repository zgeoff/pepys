# 0024: The scope of v1

- Date: 2026-11-12
- Updated: 2026-12-18
- Decided by: the owner
- Status: decided

## Decision

In v1, pepys keeps facts from boxxy, GitHub and coding-agent telemetry and builds entities and
structural links. boxxy can query the cost of a piece of work, and agents can follow a pull request
to the work behind it. pepys serves read-only queries through typed oRPC v2 routes and MCP tools.

In v1, require an access token from the API's OAuth server for MCP. Serve `/rpc` only on private
networks and accept requests without a credential. See
[public routing](./0027-rpc-stays-off-the-public-route.md).

- Deployment owners declare plug-ins for sources, consumers, link types and queries. The core works
  with any source and never imports one. The boxxy maintainers own their plug-in. boxxy submits
  signed facts through ingest.
- Ingest authenticates deliveries and requires proof of the sender for telemetry.
- The GitHub plug-in builds pull requests, releases, commits and deploys and keeps issue and review
  facts for replay. The telemetry plug-in takes OpenTelemetry logs and keeps model requests and
  reported turn costs separately.
- In each consumer, declare which entity kinds its links can join and write structural links for its
  own entities. boxxy links each attempt to its work item, agent sessions and pull requests.
- pepys publishes plug-in dependencies on npm and ships the host binary with each release. The CLI
  builds consumers and starts a deployment with one command. The host deploys consumer versions.
  Deployment owners build their own container images. For the v1 deployment, use Garage and s2-lite
  and take bucket backups.
- The API serves the change feed of each consumer that the deployment's owner names, so a program
  can act on a change as it happens.
- In v1, leave out Gmail, enrichment, compaction, search, link extraction, manual and agent links,
  entity history, champion and challenger, the lake, and snapshot and restore features. Build the
  rest of the [auth design](https://github.com/zgeoff/pepys/blob/030102b/docs/design/pepys/auth.md)
  before adding personal sources such as mail.

## Why

- A program that files work when a repo's main branch breaks needs each change as it happens.
- boxxy needs to keep every work fact and query what each piece of work cost. Agents need to follow
  a pull request back to the work behind it through MCP.
- We can build later features on the same core. We use boxxy to test whether the published kit
  supports a source that people outside pepys own.

## Rejected alternatives

| Option                                     | Why not                                                                                                                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A core API write route for boxxy           | We would tie the core to one source and require query credentials for source writes.                                                                              |
| Own the boxxy consumer and query in pepys  | We would have to duplicate the payload type and update both repositories when the fact format changes.                                                            |
| Publish a pepys container image            | Deployment owners would still build an image. We would have to release and patch a base image too.                                                                |
| Leave out links                            | We could use a private join for one cost query. Other queries and MCP tools need shared links to follow a pull request to its attempts and costs.                 |
| Include the “waiting on me” query in pepys | The deployment owner defines this cross-source query. The query needs link extraction and the owner's identity.                                                   |
| Include Gmail                              | Readers can answer the v1 questions with boxxy, GitHub and telemetry.                                                                                             |
| Keep MCP private and skip API tokens       | The owner's agents need access outside the private network. Anyone making a public request must use a credential.                                                 |
| Include the rest of the auth design        | Agents start without tokens on fresh machines. Per-agent access needs the owner to sign in or a token broker. Agents can read the v1 data under the chosen rules. |
| Leave the change feed out, as v1 first did | Every v1 reader queried on demand. A program that acts when a build breaks would have to poll (2026-12).                                                          |
| Store cost only per model request          | Some agents report an estimate per turn. We would have to invent costs for their individual requests.                                                             |
| Build issue and review tables              | Readers can run every v1 query without these tables. Keep the facts for later replay because GitHub offers limited redelivery.                                    |
