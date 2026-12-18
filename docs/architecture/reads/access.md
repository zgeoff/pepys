# Access to pepys

Ingest checks a source delivery before writing facts. The API uses credentials from its own OAuth
server to check read access before serving an MCP message. Restrict RPC to trusted callers because
the API serves RPC without checking credentials.

```mermaid
flowchart LR
    Source[Source sender] --> Ingest[Ingest checks the delivery]
    Ingest --> Log[Fact log]
    Client[MCP client] --> Proxy[Public proxy or tunnel]
    Proxy --> MCP[MCP checks read access]
    Script[Trusted RPC caller] --> Private[Private route]
    Private --> RPC[RPC]
    subgraph API[API listener]
        MCP --> Tools[Selected tools]
        RPC --> Queries[Typed queries]
    end
```

An interactive grant is the owner's recorded approval for an MCP client to read. A scope is a
permission associated with an access token. See the [overview](../overview.md) to follow stored
facts from ingest to a query.

## Sender proof at ingest

Check the delivery before decompressing the body, handing the body to the source, or returning a
cached success. Ingest verifies the GitHub webhook signature against the bytes as sent. The ingest
server refuses to start if a receive path's shared secret is missing or empty. If a POST is within
the body size limit and fails the sender check, ingest returns `401` even for a body it has stored
before.

To send telemetry to `/v1/logs`, include both the shared token and a signed `imp-identity` token.
Configure trusted issuers and set the audience to the intended recipient. The route stays closed if
you omit either setting. Use the verified token's issuer and subject as the fact's origin. Keep both
values in the key for a repeated body so identical bytes from different senders stay distinct.
Ingest checks both tokens on `/v1/metrics` and `/v1/traces` before acknowledging the deliveries it
discards.

Ingest verifies senders on `/forwarded/v1/logs` with proof specific to that route and skips the
shared-token check. Ingest loads trust at startup and refuses to start if it cannot read or validate
configured trust documents. When both routes have an audience and trusted issuers, ingest also
refuses to start if they share an audience, issuer or signing key. Keep the trust separate so a
token issued for one route cannot prove a sender on the other.

## MCP read access

The owner registers an interactive client with `clients add` and signs in with a fresh passkey check
to approve a grant. The OAuth server keeps that grant in its own SQLite database and checks it when
verifying interactive tokens, so revocation takes effect at the next check. A service client
exchanges its secret for an access token at `/oauth2/token`. The API reads the clients and their
secret digests from `PEPYS_API_SERVICE_TOKENS_FILE`. The API refuses to start if the configured file
is invalid. On `SIGHUP` the API keeps the current clients if the replacement is invalid. The API
refuses issued tokens for clients absent from the loaded file.

Check the bearer token and require the `read` scope before calling the MCP handler. Run both checks
for `POST /` because it serves the same resource as `/mcp`. The OAuth adapter's bearer check
challenges missing or invalid tokens with `401` and points to the resource metadata. After the
adapter accepts an MCP POST, the API returns `403` with `insufficient_scope` if the token lacks
`read`. The adapter also refuses an unapproved `Host` or a foreign `Origin` on an MCP POST.

### Choose what agents can read

List the tools, entity kinds and source fields to expose in the deployment's `mcp` settings. If you
omit those settings, agents see no tools. Review specialist tools and summaries before exposing
them. Specialist tools can read hidden kinds. Summaries can include fields you exclude from
inspection. Map telemetry sender names to trusted issuer and subject pairs.

Declare searchable text or numeric columns and scalar summary details in the entity kind's
presentation. Describe each inspectable field and return text or null. Keep long text in inspectable
fields and label links in both directions.

Declare specialist tools separately from RPC queries. Share an unpaged definition by registering it
on both transports. Name specialist tools `pepys_<plugin>_<action>` and declare the consumers they
read. Use plain Zod object schemas. Describe the tool and every input. Tell agents how to narrow an
oversized answer. Use the other tool's name as the key for guidance that agents should see only when
that tool is enabled.

## RPC access at the deployment

Keep `/rpc` off the public proxy or tunnel and restrict direct access to the API listener. Publish
only MCP and the OAuth routes. Set `PEPYS_API_PUBLIC_URL` with `PEPYS_AUTH_DIR` to serve those
routes beside `/rpc` on the same listener. Anyone who can reach the listener can call RPC because it
dispatches queries without a credential and bypasses the OAuth adapter's `Host` and `Origin` checks.
The [change feed](change-feed.md) sits under `/rpc/feeds/`, so the same rule keeps it private.
