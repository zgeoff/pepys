# Links

- **Status:** not built.

Use the existing `link` table, the link types consumers declare, and the host's link checks. See
[entities and links](../../architecture/reads/entities-and-links.md#link-evidence) for how they
work. To find links no single source holds, add extractors, links that keep the target reference as
written, and a way for people and agents to assert and retract links. For example, link a pull
request to the issue it closes, an email to the review it announces, or a fix to the earlier pull
request that wrote the lines it changes.

```mermaid
flowchart LR
    Facts[Source facts] --> Extract[Link extractors] --> Combine[Shared link view]
    Client[Person or agent] --> API[Manual write] --> Manual[Manual facts] --> Combine
    Combine --> Walk[Neighbourhood query]
```

## Link tables

- For a retracted link, exclude every origin's assertion from the [`link_effective` view](../../architecture/reads/entities-and-links.md#shared-views-and-traversal).
- Set a confidence threshold in each query that reads `link_effective`.
- Accept a global ID or the original reference as a target. Resolve references through the [entity alias tables](../../architecture/reads/entities-and-links.md#entity-views).

## Two shapes of link

- In a fact-mode consumer, write the link when one fact holds both ends, even if the target row is missing.
- In a scope-mode consumer, write a link that needs two facts as soon as both are indexed, in either arrival order.
- On each change, recompute the links that join facts in each affected scope from that scope's indexed facts.
- Use the smallest scope that holds both facts. Use the pull request for review and blame links.

## Structural links

Write structural links in each entity consumer so the neighbourhood query can follow them.

- Link reviews to pull requests, comments to threads and Gmail messages to threads.
- Keep each relationship in the entity table as well.

## Link extractors

| Extractor     | Reads                                                        | Writes                                                        |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| references    | pull request, issue, comment and commit text, and email text | `mentions` and `closes` links                                 |
| notifications | the headers of GitHub notification emails                    | `notifies` links from each email to its pull request or issue |
| changed lines | blame results for merged pull requests                       | `changes_lines_from` links to earlier pull requests           |
| manual        | `link.asserted` and `link.retracted` facts                   | links people and agents assert, and retractions               |

- Match GitHub URLs, full references, closing keywords and commit SHAs. Match short references only
  in GitHub text and resolve them against the repository that text came from.
- Read the notification target and reason from the email headers.
- Write a full-confidence `notifies` link to the target.
- In "waiting on me", show each review request once with the reason from the email.
- Write changed-lines links for every merged pull request. Filter for fixes or regressions at query time.

## Typed links

- Brand IDs by entity kind and references separately. Pass both as strings across the module boundary.
- Declare endpoint kinds in the registry and reject invalid pairs at type check.
- Check ID kinds against the consumer's declarations at the host boundary.
- Resolve references through aliases before using them as IDs. Omit links that resolve to the wrong kind.

## Manual and agent links

The API writes assertions, retractions and label corrections to `facts.manual`.

```ts
// API writes; manual consumers read these payloads.
type ManualClient = { id: ClientID; name: string; grantID: GrantID };
type LinkKey = { type: LinkType; from: EntityID; to: EntityID };
type ManualLinkFact =
  | { type: 'link.asserted'; payload: LinkKey & { client: ManualClient; confidence: number; evidence: string } }
  | { type: 'link.retracted'; payload: LinkKey & { client: ManualClient } };
```

- Derive each manual fact ID from the verified client ID and the caller's request ID.
- Take the client record from the verified credential and use it as the manual link's origin.
- Return HTTP 422 for an assertion with no evidence or a link with an invalid endpoint kind.
- Attribute each label correction to its client so the owner can exclude that client's corrections.

## Write access

- Grant `read` for queries and [change streams](./change-feed.md#serving-the-protocol).
- Require an OAuth grant with `write` for link assertions, retractions and label corrections.
- When the caller lacks a scope, return HTTP 403 with `insufficient_scope` and the missing scope.
- Have the owner approve `write` for each client.

## Private listeners

Follow the credential rules for each listener in the
[listener decision](../../decisions/0026-credentials-bound-to-listeners.md). For the API's current
single listener, see [API access](../../architecture/reads/access.md).

| Listener | Routes | Reach |
| -------- | ------ | ----- |
| Public | MCP and OAuth | HTTPS tunnel |
| Tailnet | `/rpc/*` | NodePort on the tailnet |
| Cluster | `/rpc/*`, `/mcp`, `GET /healthz` | ClusterIP |

```ts
// API reads this JSON file from PEPYS_API_CALLERS_FILE.
type CallersFile = {
  version: 1;
  callers: Record<string, {
    listeners: ('tailnet' | 'cluster')[];
    scopes: 'read'[];
    credentials: { id: string; sha256: string }[];
  }>;
};
```

- Return 404 for paths the listener does not serve and 401 for a credential of the wrong listener.
- Return HTTP 200 for `GET /healthz` from allowed cluster peers without checking credentials or reading the store.
- Bind the cluster listener with `PEPYS_API_HOST` and `PEPYS_API_PORT`.
- Bind the public listener with `PEPYS_API_PUBLIC_HOST` and `PEPYS_API_PUBLIC_PORT` (default `127.0.0.1:8082`).
- Bind the tailnet listener only when `PEPYS_API_TAILNET_SOURCES` lists comma-separated CIDRs.
- Require `PEPYS_API_TAILNET_HOST` for that listener and default `PEPYS_API_TAILNET_PORT` to `8083`.
- Reject malformed tailnet CIDRs, loopback and ranges wider than IPv4 `/10` or IPv6 `/48`.
- Refuse to start if listeners share a port.
- If a tailnet caller's address falls outside `PEPYS_API_TAILNET_SOURCES`, return HTTP 403 before checking the token.
- Return 403 on the cluster port for addresses in `100.64.0.0/10` or `fd7a:115c:a1e0::/48`.
- Use `externalTrafficPolicy: Local` on the tailnet NodePort to preserve the client address.
- Match private bearer tokens by SHA-256 digest and store only the digest in the callers file.
- Require a caller name that matches `^[a-z][a-z0-9-]{0,31}$`.
- Require at least one listener and at least one `read` scope per caller. Reject repeated listeners.
- Require a nonempty credential ID that is unique within its caller. Require each digest to be
  globally unique and contain 64 lowercase hex digits.
- Accept an empty caller map or credential list. Reject unknown fields.
- Exit 1 if `PEPYS_API_CALLERS_FILE` is unset, unreadable or invalid. Keep digests out of errors.
- Reload the file on directory changes and every 30 seconds. Keep the last valid file on failure.
