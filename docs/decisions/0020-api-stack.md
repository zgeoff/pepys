# 0020: One API process with typed routes and explicitly selected MCP tools

- Date: 2026-10-22
- Updated: 2026-12-13
- Decided by: the owner
- Status: decided

## Decision

Run the API in one Bun process with Elysia v2 and oRPC v2. Let plug-in authors choose which
procedures to publish as MCP tools, and generate each tool from its typed procedure. Serve MCP over
Streamable HTTP. Let callers reach MCP and sign-in from the public internet. Keep
[RPC private](./0027-rpc-stays-off-the-public-route.md). See
[OAuth sign-in](./0025-own-oauth-server-with-passkey.md) and
[listener credentials](./0026-credentials-bound-to-listeners.md).

## Why

- Plug-in authors can share calculations across RPC and MCP. They can publish an unpaged procedure
  on both transports when its answer suits both callers.
- In October 2026, developers could use oRPC's own MCP integration only with v2.

## Rejected alternatives

| Option                        | Why not                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Hand-written REST routes      | The owner wants a typed API layer in every project.                               |
| Elysia v1                     | The owner adopts new major versions early.                                        |
| A tailnet-only API            | The owner's agents need to reach MCP from devices and places outside the tailnet. |
| Publish every query as a tool | An application can process a whole session. An agent may need only the totals.    |
