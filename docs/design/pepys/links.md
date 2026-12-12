# Links

- **Status:** not built.

The `link` table, the link types a consumer declares, and the host's check of each link are built,
as [entities and links](../../architecture/reads/entities-and-links.md#link-evidence) describes. This design
adds what finds links no single source holds: the link extractors, links whose target is a reference
as the text wrote it, manual links from people and agents, and retractions. A pull request that
closes an issue, an email that notifies about a review, and a fix that changes lines an earlier pull
request wrote are each such a link.

## Link tables

A manual link takes its origin from the client that the manual fact records, so links that one agent
asserted stay distinguishable from the owner's.

Extend the existing
[`link_effective` view](../../architecture/reads/entities-and-links.md#shared-views-and-traversal),
which combines assertions across consumers, to exclude every origin's assertion of a retracted
link. Queries read that view, and each query sets its own confidence threshold.

A link's target is a global ID or a reference as the text wrote it, such as `acme/api#412`. The
alias tables of [entities](../../architecture/reads/entities-and-links.md#entity-views) resolve a reference to an ID.

## Two shapes of link

A single-event link comes from one fact that holds both ends, such as "Fixes #412" in a pull request
body. A fact-mode consumer writes it as soon as it reads the fact, and arrival order does not
matter, because a link needs no target row to exist.

A join link needs two facts together, such as a review finding and a later commit that changes the
flagged lines. Whichever fact arrives second must create the link. A scope-mode consumer recomputes
every join link for one entity from that entity's indexed facts on each change, so the link appears
once both facts are indexed for that entity, whatever order they came in. The scope is the smallest
unit that holds both sides of the join: the pull request for review links, the fix pull request for
blame links.

## Structural links

Entity consumers write the structural links of their own kind: a review reviews a pull request, a
comment sits in a thread, a message sits in a Gmail thread. Those relations exist as columns in the
entity tables as well, but the neighbourhood walk follows links only, and the structural links let
it see the whole graph.

## Link extractors

| Extractor     | Reads                                                        | Writes                                                        |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| references    | pull request, issue, comment and commit text, and email text | `mentions` and `closes` links                                 |
| notifications | the headers of GitHub notification emails                    | `notifies` links from each email to its pull request or issue |
| changed lines | blame results for merged pull requests                       | `changes_lines_from` links to earlier pull requests           |
| manual        | `link.asserted` and `link.retracted` facts                   | links people and agents assert, and retractions               |

The references extractor matches GitHub URLs, full references such as `acme/api#412`, short
references such as `#412`, closing keywords and commit SHAs. A short reference means the text's own
repository, so the extractor matches it only in GitHub text and skips it in email.

GitHub notification emails carry headers that name their pull request or issue exactly, and a header
that gives the reason the owner received the email, such as a review request or a mention. A
`notifies` link ties each email to its subject with full confidence. It lets "waiting on me" show a
review request once instead of twice, and lets it use the reason.

The changed-lines extractor writes a link for every merged pull request, not only for fixes. Whether
a pull request was a fix, and whether the lines it changed were a regression, is a filter the asker
applies at query time: a title convention, a closing link to a bug issue, or a review finding on
those lines.

## Typed links

Every ID carries its entity kind in its type, and a registry of link types declares which kinds each
link type connects. Building a link of the wrong kinds fails the type check. A reference extracted
from text has its own branded type, and a query cannot use a reference where it needs an ID until
the alias table resolves it.

The brands exist only in TypeScript, and the module boundary passes plain strings. The host
therefore checks each link against the writing consumer's declarations and rejects wrong kinds.
An ID carries its kind in its prefix, so the built host checks an ID end when the operation
arrives. This design adds the check of a reference end. A reference written as text carries no kind,
so its kind is checked when the alias table resolves it, and a reference that resolves to the wrong
kind is left out of the effective link view.

## Manual and agent links

People and agents assert and retract links through the [API](https://github.com/zgeoff/pepys/blob/030102b/docs/design/pepys/api.md#the-core-catalog), which writes them to the
manual fact stream. A retraction removes a link for every origin. An agent's link carries the
agent's origin, a confidence and required evidence. Every manual fact records the client that wrote
it, so all of one agent's links can be retracted together.
