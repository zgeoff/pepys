# 0020: One API process with typed routes and explicitly selected MCP tools

- Date: 2026-10-22
- Updated: 2026-12-13
- Status: decided

## Decision

The API is one Bun process running Elysia v2, oRPC v2 for typed routes, and an MCP server over the
MCP spec's streamable HTTP transport. MCP and sign-in are public, and the oRPC routes stay on the
owner's Tailscale network, the tailnet, as [0027](./0027-rpc-stays-off-the-public-route.md) sets
out. Plug-in authors choose which typed procedures to publish as MCP tools.
[0025](./0025-own-oauth-server-with-passkey.md) and [0026](./0026-credentials-bound-to-listeners.md)
set how the API checks its callers.

## Rejected alternatives

| Option                        | Why not                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| hand-written REST routes      | the owner wants a typed API layer in every project                                  |
| Elysia v1                     | the owner adopts new major versions early                                           |
| the API on the tailnet only   | the owner's agents reach MCP from devices and places off the tailnet                |
| publish every query as a tool | an application can process a whole session, while an agent may need only the totals |

## Why

Plug-in authors can share the calculation behind an application query and an agent's summary. They
can publish one unpaged procedure on both transports when the answer suits both callers. The API
generates tools from the procedures the author selects.
