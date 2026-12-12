# 0020: One API process on Elysia v2, oRPC and MCP

- Date: 2026-10-22
- Updated: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Run the API in one Bun process with Elysia v2 and oRPC v2. Define each query as one oRPC procedure.
Expose each procedure as a typed route and an MCP tool. Serve MCP over Streamable HTTP. Make MCP
and sign-in reachable from the public internet. Serve typed oRPC routes only on the owner's
Tailscale network (the tailnet), as specified in decision 0027. Authenticate callers according to
decisions 0025 and 0026.

## Why

- The owner's scripts and agents can use the same set of queries.
- In October 2026, oRPC's own MCP integration was available only in v2.

## Rejected alternatives

| Option                   | Why not                                                                           |
| ------------------------ | --------------------------------------------------------------------------------- |
| Hand-written REST routes | The owner wants a typed API layer in every project.                               |
| Elysia v1                | The owner adopts new major versions early.                                        |
| A tailnet-only API       | The owner's agents need to reach MCP from devices and places outside the tailnet. |
