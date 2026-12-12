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

Extend the existing
[`link_effective` view](../../architecture/reads/entities-and-links.md#shared-views-and-traversal),
which combines assertions across consumers, to exclude every origin's assertion of a retracted link.
Queries read that view, and each query sets its own confidence threshold.

A link's target is a global ID or a reference as written in the text, such as `acme/api#412`.
Resolve references to IDs using the
[entity alias tables](../../architecture/reads/entities-and-links.md#entity-views).

## Two shapes of link

When one fact holds both ends of a link, have a fact-mode consumer write the link as soon as it
reads the fact. For example, a pull request body might say "Fixes #412". Facts can arrive in any
order because the link can exist without a target row.

When a link needs two facts, create it when the second fact arrives. For example, link a review
finding to a later commit that changes the flagged lines. Have a scope-mode consumer recompute all
links that join facts for one entity from that entity's indexed facts on each change. The link
appears as soon as both facts are indexed, regardless of arrival order. Scope each join to the
smallest unit that holds both sides. Use the pull request as the scope for review and blame links.

## Structural links

Have each entity consumer write the structural links for its own kind. For example, link a review to
its pull request, a comment to its thread, and a message to its Gmail thread. Keep those
relationships as columns in the entity tables too. The neighbourhood walk follows only links, so
write the structural links to make the whole graph reachable.

## Link extractors

| Extractor     | Reads                                                        | Writes                                                        |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| references    | pull request, issue, comment and commit text, and email text | `mentions` and `closes` links                                 |
| notifications | the headers of GitHub notification emails                    | `notifies` links from each email to its pull request or issue |
| changed lines | blame results for merged pull requests                       | `changes_lines_from` links to earlier pull requests           |
| manual        | `link.asserted` and `link.retracted` facts                   | links people and agents assert, and retractions               |

The references extractor matches GitHub URLs, full references such as `acme/api#412`, short
references such as `#412`, closing keywords and commit SHAs. Match short references only in GitHub
text because they refer to the repository that contains the text.

Read the exact pull request or issue from the GitHub notification email headers. Read the reason the
owner received the email from its own header, such as a review request or a mention. Write a
`notifies` link with full confidence from each email to its pull request or issue. In "waiting on
me", use the link to show each review request once and to use the reason from the email.

Have the changed-lines extractor write a link for every merged pull request. When you query, use a
title convention, a closing link to a bug issue, or a review finding on the changed lines to filter
by whether the pull request was a fix or the changed lines were a regression.

## Typed links

Give each ID a type that includes its entity kind. In the registry of link types, declare which
kinds each link type connects. The type checker rejects links between the wrong kinds. Give
references extracted from text their own branded type. If a query needs an ID, resolve the reference
through the alias table first.

Pass plain strings across the module boundary because brands exist only in TypeScript. The host
checks each link against the declarations of the consumer that wrote it and rejects wrong kinds. The
host already checks the ID prefix for the entity kind when the operation arrives. A reference as
written in text has no kind. Check its kind when resolving it through the alias table and omit the
link from the effective view if the reference resolves to the wrong kind.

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

The [listener decision](../../decisions/0026-credentials-bound-to-listeners.md) defines which
credentials each listener accepts. See [current access](../../architecture/reads/access.md) for
the API's single listener.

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
- Restrict tailnet callers to `PEPYS_API_TAILNET_SOURCES`. Reject tailnet addresses on the cluster port.
- Use `externalTrafficPolicy: Local` on the tailnet NodePort to preserve the client address.
- Give each private caller its own token and store only its digest in the callers file.
- Reload the file on directory changes and every 30 seconds. Keep the last valid file on failure.
