# 0020: One API process on Elysia v2, oRPC and MCP

- Date: 2026-10-22
- Updated: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Run the API in one Bun process with Elysia v2 and oRPC v2. Define each query as one oRPC procedure.
Expose each procedure as a typed route and an MCP tool. Serve MCP over Streamable HTTP. Let callers
reach MCP and sign-in from the public internet. Keep [RPC private](./0027-rpc-stays-off-the-public-route.md). See
[OAuth sign-in](./0025-own-oauth-server-with-passkey.md) and
[listener credentials](./0026-credentials-bound-to-listeners.md).

## Why

- The owner's scripts and agents can use the same set of queries.
- In October 2026, developers could use oRPC's own MCP integration only with v2.

## Rejected alternatives

| Option                   | Why not                                                                           |
| ------------------------ | --------------------------------------------------------------------------------- |
| Hand-written REST routes | The owner wants a typed API layer in every project.                               |
| Elysia v1                | The owner adopts new major versions early.                                        |
| A tailnet-only API       | The owner's agents need to reach MCP from devices and places outside the tailnet. |
