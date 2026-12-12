# Access to pepys

Ingest checks a source delivery before it can write facts. The API checks read access before it
serves an MCP message, using credentials issued by its own OAuth server. When enabled, MCP
shares a listener and queries with RPC, so restrict RPC to trusted callers.

```mermaid
flowchart LR
    Source[Source sender] --> Ingest[Ingest checks the delivery]
    Ingest --> Log[Fact log]
    Client[MCP client] --> Proxy[Public proxy or tunnel]
    Proxy --> MCP[MCP checks read access]
    Script[Trusted RPC caller] --> Private[Private route]
    Private --> RPC[RPC]
    subgraph API[API listener]
        MCP --> Queries[Shared queries]
        RPC --> Queries
    end
```

An interactive grant records the owner's approval for an MCP client to read. A scope names what
an access token permits. The [overview](../overview.md) follows stored facts from ingest to a query.

## Sender proof at ingest

Keep delivery checks ahead of decompressing the body, handing it to the source, or returning a
cached success. Ingest verifies the GitHub webhook signature against the bytes as sent. The ingest
server refuses to start if a receive path's shared secret is missing or empty. For a POST within
the body size limit, ingest returns `401` if proof fails, even for a body it has stored before.

Telemetry on `/v1/logs` needs both the shared token and a signed `imp-identity` token. The
deployment supplies trusted issuers and an audience, which names the intended recipient. Missing
issuer or audience settings leave the route closed. Telemetry takes the issuer and subject for
the fact's origin from the verified token. Keep both values in the key for a repeated body so
identical bytes from different senders stay distinct. Ingest applies both checks to `/v1/metrics`
and `/v1/traces` before acknowledging a delivery it discards.

Ingest's `/forwarded/v1/logs` route uses its own sender proof in place of the shared-token check.
Ingest loads trust at startup and refuses to start if it cannot read or validate configured
trust documents. When both routes have an audience and trusted issuers, ingest also refuses to
start if they share an audience, issuer or signing key. Keep the trust separate so a token issued
for one route cannot prove a sender on the other.

## MCP read access

The owner registers an interactive client with `clients add` and signs in with a fresh passkey
check to approve a grant. The OAuth server keeps that grant in its own SQLite database and checks
it when verifying interactive tokens, so revocation takes effect at the next check. A service
client exchanges its secret for an access token at `/oauth2/token`. The API reads the clients
and their secret digests from `PEPYS_API_SERVICE_TOKENS_FILE`. An invalid configured file stops
startup. On `SIGHUP` the API keeps the current clients if the replacement is invalid. The API
refuses issued tokens for clients absent from the loaded file.

Keep the bearer token and `read` checks in front of the MCP handler, including for `POST /`,
which serves the same resource as `/mcp`. The OAuth adapter's bearer check challenges missing or
invalid tokens with `401` and points to the resource metadata. After the adapter accepts an MCP
POST, the API answers `403` with `insufficient_scope` if the token lacks `read`. The adapter also
refuses an unapproved `Host` or a foreign `Origin` on an MCP POST. The shared queries receive the
same store context on both transports, so they rely on the transport or deployment to control
who reaches them.

## RPC access at the deployment

Keep `/rpc` off the public proxy or tunnel and restrict direct access to the API listener. Publish
only MCP and the OAuth routes. Set `PEPYS_API_PUBLIC_URL` with `PEPYS_AUTH_DIR` to serve those
routes beside `/rpc` on the same listener. RPC dispatches queries without a credential and
bypasses the OAuth adapter's `Host` and `Origin` checks, so access to the listener gives a caller
access to RPC.
