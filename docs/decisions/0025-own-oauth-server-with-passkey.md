# 0025: The API runs its own OAuth server, and the owner signs in with a passkey

- Date: 2026-11-12
- Decided by: the owner
- Status: decided

## Decision

The API runs its own OAuth 2.1 authorization server and issues access tokens to the owner's MCP
clients. The owner must explicitly register each client before it can start browser authorization.
The owner is the sole user and signs in only with a passkey. For each browser authorization, the
owner must sign in again with a passkey. If the owner loses every passkey, they can use
administrative access to reset enrollment and register a new one.

See [MCP read access](../architecture/reads/access.md#mcp-read-access) for how authorization works.

## Why

- As the only pepys user, the owner needs no separate user accounts.
- The owner can use a passkey on each of their devices. Passkeys resist guessing and phishing.
- In November 2026, the owner had a working example in their agent control tower, atc. The example
  server met the MCP authorization specification.

## Rejected alternatives

| Option                                                          | Why not                                                                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| An outside identity provider                                    | The owner would have to trust and maintain a second system for one user.                                                                          |
| A sign-in code the owner approves with an API token             | The owner gets no API token from pepys to approve a code.                                                                                         |
| Dynamic client registration or client ID metadata documents     | Any client could start authorization and show the owner a consent page.                                                                           |
| A shared auth package with atc before pepys runs its own server | The owner needed authentication in place before the API held personal data. They chose to proceed without waiting for a shared package (2026-11). |
