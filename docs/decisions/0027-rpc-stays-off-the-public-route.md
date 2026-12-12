# 0027: Keep `/rpc` off the public route

- Date: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Use the owner's shared Cloudflare tunnel to expose only MCP and the OAuth endpoints MCP clients need,
including sign-in pages. Serve typed oRPC queries under `/rpc` only on the owner's Tailscale
network (the tailnet). Require a service token for each `/rpc` request.

## Why

- The owner needs public MCP access when running agents on devices or in places outside the tailnet.
- The owner's scripts call `/rpc` from a PC on the tailnet. Tailscale encrypts traffic and
  authenticates each device, so `/rpc` needs neither a public route nor its own TLS.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Public `/rpc` with OAuth tokens | The owner would need a browser for interactive sign-in before running scripts on the PC. |
| Public `/rpc` with service tokens | Someone with a leaked token could use it from anywhere on the internet. |
| A public port and a separate TLS certificate for MCP | MCP sends one short reply per request, so the shared tunnel is enough. The owner would have to renew a certificate and maintain another open port. |
