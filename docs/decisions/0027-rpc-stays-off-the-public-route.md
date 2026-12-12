# 0027: Keep `/rpc` off the public route

- Date: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

Use the owner's shared Cloudflare tunnel to expose only MCP and the OAuth endpoints MCP clients
need, including sign-in pages. Keep `/rpc` private. See the
[listener decision](./0026-credentials-bound-to-listeners.md) for private credentials.

See [how to restrict RPC access](../architecture/reads/access.md#rpc-access-at-the-deployment).

## Why

- The owner needs public MCP access when running agents on devices or in places outside the tailnet.
- The owner calls `/rpc` from scripts on a PC connected to their Tailscale network (the tailnet).
  The owner can serve `/rpc`
  without a public route or its own TLS because Tailscale encrypts traffic and authenticates each
  device.

## Rejected alternatives

| Option                                               | Why not                                                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public `/rpc` with OAuth tokens                      | The owner would need a browser for interactive sign-in before running scripts on the PC.                                                                                            |
| Public `/rpc` with service tokens                    | Someone with a leaked token could use it from anywhere on the internet.                                                                                                             |
| A public port and a separate TLS certificate for MCP | The owner can use the shared tunnel because MCP sends one short reply per request. Under this option, the owner would have to renew the certificate and maintain another open port. |
