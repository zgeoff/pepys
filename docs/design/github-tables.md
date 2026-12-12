# GitHub tables for six more kinds

- **Status:** agreed

The GitHub plug-in stores the facts of repositories, pull request reviews, review comments, review
threads, issue comments and issues. It has no consumer for them, so the `get_entity` and
`neighbourhood` queries never return an entity of these kinds. Add one consumer, table and entity
view for each of the six kinds. Write a parent link once the consumer has the parent ID. Give the
pull request consumer a repository link and a merge commit alias.

Read
[the GitHub plug-in](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/plug-ins/github.md)
for the fact families and the pull request consumer. Read
[the host](../architecture/store/projections.md#projections) for fact mode, scope mode, what a
consumer can read and how link checks work. Read
[Entities and links](../architecture/reads/entities-and-links.md#entities-and-links) for entity
views, aliases, links and hub link types.

## Shape

Each box is an entity kind. Each arrow is a link type, and points from a row to its parent. The
consumer of the row's kind writes the link.

```mermaid
flowchart LR
  review["github:pull_request_review"] -->|reviews| pr["github:pull_request"]
  comment["github:review_comment"] -->|comment_in| thread["github:review_thread"]
  thread -->|thread_on| pr
  issueComment["github:issue_comment"] -->|comment_on| pr
  issueComment -->|comment_on| issue["github:issue"]
  pr -->|"in_repository (hub)"| repo["github:repo"]
  issue -->|"in_repository (hub)"| repo
```

## Contracts

### The consumers

| Consumer                     | Streams                                                     | Link it writes  |
| ---------------------------- | ----------------------------------------------------------- | --------------- |
| `github_repository`          | `facts.github.repository`                                   | none            |
| `github_issue`               | `facts.github.issue`                                        | `in_repository` |
| `github_pull_request_review` | `facts.github.pull_request_review`                          | `reviews`       |
| `github_review_comment`      | `facts.github.review_comment`                               | `comment_in`    |
| `github_review_thread`       | `facts.github.review_comment`, `facts.github.review_thread` | `thread_on`     |
| `github_issue_comment`       | `facts.github.pull_request`, `facts.github.issue_comment`   | `comment_on`    |
| `github_pull_request`        | `facts.github.pull_request`                                 | `in_repository` |

Run the first six consumers in fact mode. See [The tables](#the-tables) for their tables. In scope
mode, the host passes only facts whose `entity` matches the scope. A review or comment fact has the
review or comment as its `entity`, so a pull request scope would miss those facts.

Use the review consumer's declaration as a model. Declare the link type and list it in `links`.

```ts
// source-github, the declaration file of the review consumer
const reviews = defineLinkType({
  name: 'reviews',
  from: ['github:pull_request_review'],
  to: ['github:pull_request'],
  hub: false,
});

export const githubPullRequestReviewConsumer = defineConsumer({
  name: 'github_pull_request_review',
  entry: new URL('consumers/github-pull-request-review.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [pullRequestReviewFamily.stream] },
  tables: { github_pull_request_review, github_pull_request_review_alias },
  entityViews: [
    {
      table: 'github_pull_request_review',
      kind: pullRequestReviewFamily.entityKind,
      id: 'id',
      title: 'state',
      url: 'url',
      actor: 'author_id',
      updatedAt: 'updated_at',
    },
  ],
  reads: ['github_pull_request_review', 'github_pull_request_review_alias'],
  links: [reviews],
});
```

Return one list of operations per fact. For a winning review fact, include the row and its parent
link in that list.

```ts
// the answer to the first fact of review 9001 on pull request 77
[
  { upsert: { github_pull_request_review: { id, pull_request_id: pullRequestID /* … */ } } },
  { upsert: { github_pull_request_review_alias: { alias, entity_id: id, updated_at } } },
  linkReviews({ from: id, to: pullRequestID, confidence: 1, evidence: fact.id }),
];
```

### The link types

```ts
// source-github. One constant, which the issue and the pull request declarations both list: the
// deployment check refuses one name with two shapes, and the order of `from` is part of the shape.
export const inRepository = defineLinkType({
  name: 'in_repository',
  from: ['github:issue', 'github:pull_request'],
  to: ['github:repo'],
  hub: true,
});
```

| Link type       | `from`                                | `to`                                  | `hub` |
| --------------- | ------------------------------------- | ------------------------------------- | ----- |
| `reviews`       | `github:pull_request_review`          | `github:pull_request`                 | false |
| `comment_in`    | `github:review_comment`               | `github:review_thread`                | false |
| `thread_on`     | `github:review_thread`                | `github:pull_request`                 | false |
| `comment_on`    | `github:issue_comment`                | `github:issue`, `github:pull_request` | false |
| `in_repository` | `github:issue`, `github:pull_request` | `github:repo`                         | true  |

Declare `in_repository` as a
[hub link type](../architecture/reads/entities-and-links.md#link-evidence) because one repository
has thousands of pull requests. Set `includeHubs` to make `neighbourhood` follow hub links.

- Leave `includeHubs` unset to skip `in_repository` links, even with `in_repository` in `linkTypes`.
  A walk from a pull request then never reaches its repository.
- Set `includeHubs` and start at a repository to reach its pull requests and issues. `neighbourhood`
  sets `isTruncated` when matching link rows or newly reached IDs exceed the limits. It considers at
  most 1,000 link rows per hop and returns at most 200 entities.

### The tables

Use `id` as the primary key in every entity table, `entityID` for every ID column and `timestamp`
for every time column. Make each column non-null unless marked nullable. A fact's payload is the
webhook delivery, which can include other objects, such as the pull request in a review delivery.
Store only the fact's own object in the `payload` column. For a review row, store the `review`
object.

```text
github_repository             index: none
  id                          github:repo:<repository.id>
  full_name                   text; the view's title
  owner_id         nullable   github:user:<repository.owner.id>; the view's actor
  url                         repository.html_url
  is_private, is_archived     boolean
  default_branch   nullable   text
  created_at       nullable
  updated_at                  the fact's time
  deleted_at       nullable   the view's deletedAt
  payload                     json

github_issue                  index: repository_id
  id                          github:issue:<issue.id>
  repository_id               github:repo:<repository.id>
  number                      integer
  title                       text
  state                       text
  author_id        nullable   github:user:<issue.user.id>; the view's actor
  url                         issue.html_url
  created_at, updated_at
  closed_at        nullable
  deleted_at       nullable   the view's deletedAt
  payload                     json

github_pull_request_review    index: pull_request_id
  id                          github:pull_request_review:<review.id>
  pull_request_id             github:pull_request:<pull_request.id>
  repository_id
  state                       text; the view's title
  author_id        nullable   github:user:<review.user.id>; the view's actor
  url                         review.html_url
  commit_sha       nullable   text
  submitted_at     nullable
  updated_at                  pull_request.updated_at of the winning fact
  payload                     json

github_review_comment         indexes: thread_id; pull_request_id
  id                          github:review_comment:<comment.id>
  thread_id                   github:review_thread:<comment.in_reply_to_id, else comment.id>
  pull_request_id, repository_id
  review_id        nullable   github:pull_request_review:<comment.pull_request_review_id>
  author_id        nullable   the view's actor
  title                       text; the first line of comment.body that is not empty, else the path
  path                        text
  url                         comment.html_url
  created_at, updated_at
  deleted_at       nullable   the view's deletedAt
  payload                     json

github_review_thread          index: pull_request_id
  id                          the entity of a thread fact; the thread_id of a comment fact
  pull_request_id, repository_id
  path                        text; the view's title
  url                         the view's url; the view has no actor
  started_at                  the time of the thread's earliest fact
  evidence                    text; the ID of the thread's earliest fact
  is_resolved                 boolean; false until a thread fact arrives
  resolution_at    nullable   the time of the newest thread fact
  resolution_fact  nullable   text; the ID of the newest thread fact
  updated_at                  the latest time of any fact of the thread

github_issue_comment          index: repository_id, parent_number
  id                          github:issue_comment:<comment.id>
  repository_id
  parent_number               integer; issue.number
  is_on_pull_request          boolean; the payload has an `issue.pull_request` object
  issue_id                    github:issue:<issue.id>; no issue row has this ID for a pull request
  author_id        nullable   the view's actor
  title                       text; the first line of comment.body that is not empty, else ''
  url                         comment.html_url
  created_at, updated_at
  deleted_at       nullable   the view's deletedAt
  payload                     json

github_issue_comment_parent   primary key: repository_id, number
  repository_id
  number                      integer; a pull request's number
  pull_request_id  nullable   null until the consumer reads a pull request fact with this key
  waiting                     json; [{ comment, evidence }] sorted by comment, [] once the ID is set
```

For each kind with aliases below, add an alias table to its consumer. Name the alias table by adding
`_alias` to the entity table name. Read
[Aliases](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/queries/entities-and-links.md#aliases)
for the table columns and the rule for writing alias rows.

| Kind           | Aliases                                                                                |
| -------------- | -------------------------------------------------------------------------------------- |
| repository     | `html_url`, and `full_name`, which has the form `<owner>/<repo>`                       |
| issue          | `html_url`, and `<owner>/<repo>#<number>`                                              |
| review         | `html_url`                                                                             |
| review comment | `html_url`                                                                             |
| issue comment  | `html_url`                                                                             |
| review thread  | none                                                                                   |
| pull request   | `html_url`, `<owner>/<repo>#<number>`, and `merge_commit_sha` once `is_merged` is true |

## Constraints

### Which fact wins

Keep one row per object and prefer the fact with the later time, as the `github_pull_request`
consumer does. The fact whose row the consumer keeps wins, and the other fact loses. For the thread
consumer, follow [Review threads](#review-threads).

- A fact's time is its `at`, for every kind but a review. Ingest takes `at` from the object's update
  time when present, with repository creation time as the fallback for repository facts and pull
  request update time as the fallback for thread facts.
- A review fact's time is the `pull_request.updated_at` of its payload, which ingest requires in
  every review fact. Ingest uses the review's `submitted_at` for `at` when present and falls back to
  `pull_request.updated_at`.
- Keep a fact's row when there is no stored row or the fact's time is later than the stored time. If
  the times match and the rows differ, keep the row from the later fact in the stream because the
  host applies facts in stream order.
- A fact loses when its time is earlier than the stored row's time or when the times and rows match.
- Return an empty answer for a fact that loses unless it is a deletion fact.
- For a deletion fact, the consumer sets `deleted_at` to the fact's time. When the deletion fact
  loses, the consumer writes the stored row with only `deleted_at` changed. The consumer never
  clears `deleted_at`.
- The deletion facts are `github.repository.deleted`, `github.issue.deleted`,
  `github.review_comment.deleted` and `github.issue_comment.deleted`. GitHub sends no deletion for a
  review or a review thread, so their tables have no `deleted_at`.
- The review consumer never changes a stored `state` of `dismissed`, whatever fact wins. GitHub has
  no action that takes a dismissal back.

### Every consumer

- Change only the consumer's own tables. For example, leave the pull request table alone when
  processing a review fact that includes a pull request.
- Return an empty answer when the fact lacks a field the row needs.
- In the issue, review and review comment consumers, return the link to the parent only when a fact
  wins. Set `confidence: 1` and use the fact's ID as `evidence`. For the thread and issue comment
  consumers, follow [Review threads](#review-threads) and
  [Issue comments and their parent](#issue-comments-and-their-parent).
- Keep the links for a row that GitHub deleted. `neighbourhood` lists the deleted row's ID in
  `unresolved`.
- Expect the same rows, aliases and links in either order for one object's updates with distinct
  times and the same aliases and parent. Deletions and dismissals are exceptions. The last applied
  deletion sets `deleted_at`. A dismissal that loses leaves `state` alone.
- In the thread and issue comment consumers, produce the same rows and links whichever stream's
  facts arrive first. Each consumer reads two streams. A replay can produce different rows if a
  consumer relies on order across streams, because both `pepys up` and `pepys run` read each stream
  to its sampled tail before reading the next.

### Review threads

Merge every comment fact for the thread with the thread's `resolved` and `unresolved` facts. For
each update, read only the incoming fact and the stored thread row.

- A review comment's thread ID is `comment.in_reply_to_id` when the comment has one, else
  `comment.id`. For a thread fact, ingest uses the ID of the first comment without an
  `in_reply_to_id`, or the first listed reply's `in_reply_to_id` when the root comment is absent, so
  the facts of both streams reach one thread row.
- Create the thread row from the first fact that arrives, even if it is a reply. Merge each later
  fact into the row.
- Take `path`, `url`, `started_at` and `evidence` from the fact with the earliest `at`. If times
  match, use the smaller fact ID. For a comment fact, take `path` and `html_url` from its comment.
  For a thread fact, take them from the comment with the smallest ID in `thread.comments`.
- Set `is_resolved`, `resolution_at` and `resolution_fact` only from thread facts. Use the thread
  fact with the latest `at`. If times match, use the larger fact ID.
- `updated_at` is the latest `at` of every fact of the thread.
- When the merged row differs from the stored row, the consumer returns the row and the `thread_on`
  link, with the row's `evidence` as the link's evidence. Otherwise it returns an empty answer.
- Order facts only by `at` and fact ID so that two facts with equal times produce the same row in
  either arrival order.

### Issue comments and their parent

Read the pull request stream in the issue comment consumer because the comment payload lacks the
pull request ID. Even for a comment on a pull request, the payload has the issue's ID and number.
Keep one row in `github_issue_comment_parent` per pull request number in each repository.

- Apply [Which fact wins](#which-fact-wins) to every comment fact. For a losing deletion, update
  only `deleted_at`. Use the parent lookup and link rules below only for winning comment facts.
- For a comment whose payload has no `issue.pull_request` object, the consumer writes `comment_on`
  to `issue_id`, and reads no parent row.
- For a comment on a pull request, the consumer reads the parent row whose key is the comment's
  `repository_id` and `parent_number`.
  - When the parent row has a `pull_request_id`, write `comment_on` to that ID.
  - When the parent row is missing or its `pull_request_id` is null, write the comment row and skip
    the link. Write the parent row with the comment and the fact's ID in `waiting`, replacing any
    earlier entry for that comment.
- For a pull request fact, the consumer reads the parent row whose key is the pull request's base
  repository ID and number.
  - When no parent row exists, the consumer writes one with the `pull_request_id` and an empty
    `waiting`.
  - When the parent row holds a `pull_request_id`, the consumer returns an empty answer.
  - When the parent row has a null `pull_request_id`, set the ID and empty `waiting`. In the same
    answer, write one `comment_on` link for each entry that was in `waiting`. Use the entry's
    evidence for the link.
- For a pull request fact, the consumer changes no `github_issue_comment` row.
- The consumer compares times only between two facts of one comment, which share a stream.

### The pull request consumer

- For a fact that wins, the consumer writes the `in_repository` link from the pull request to its
  `repository_id`.
- When a fact wins for a merged pull request with a `merge_commit_sha`, write the SHA as an alias
  using the rule in
  [Aliases](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/queries/entities-and-links.md#aliases).
- Change the pull request consumer's entry file to give it a new version. `pepys up` replays
  `facts.github.pull_request` into a separate database, then replaces the consumer's current link.
  See [Versions](../architecture/store/consumer-versions.md#replay-and-publication).

## Decisions

- **Use one consumer per kind.** When one kind's entry file changes, the host replays only that
  kind's streams.
- **Read the comment stream in the thread consumer.** The thread stream has only `resolved` and
  `unresolved` facts, so a thread that nobody resolved has no fact there.
- **Skip aliases for threads.** A thread has no URL of its own. Use one of its comments' URLs for
  the thread row's `url` and keep the alias on that comment.
- **Look up pull requests in the issue comment consumer's parent table.** A fact-mode consumer reads
  only its own tables and only by key. Use a repository ID and pull request number as the key
  because both stay the same when someone renames the repository.
- **Keep each waiting comment in the parent row until the consumer reads a fact for its pull
  request.** The consumer can then find every waiting comment with one read by key.
- **The pull request consumer writes `in_repository`.** Only the pull request consumer builds the
  pull request row, which holds the repository ID.
- **Use `in_repository` only to link issues and pull requests to their repository.** To reach the
  repository from any other kind, go through its issue or pull request.
- **Keep a deleted row's links.** A deleted comment still belongs to its pull request.
  `neighbourhood` reports the deleted end as unresolved.
- **The review consumer orders facts by `pull_request.updated_at`, and keeps `dismissed`.** A
  review's `submitted_at` can be absent and stays the same across updates that include it.

## Tests

Run the consumers in memory with
[the test store](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/consumers/plug-ins-and-build.md#the-test-store).
Use `applyInBothOrders` to apply a list of facts in order and in reverse. The helper sets `isSame`
when both runs produce the same rows and links. See
[Writing an entry file](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/consumers/plug-ins-and-build.md#writing-an-entry-file).

| Test                 | Where                                           | Asserts                                                                                 |
| -------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| consumer unit tests  | beside each entry file under `consumers/`       | the full answer, with `toStrictEqual`                                                   |
| arrival order        | each declaration's test file                    | `applyInBothOrders` sets `isSame` as required under [Every consumer](#every-consumer)   |
| order across streams | the thread and issue comment declaration tests  | `applyInBothOrders` sets `isSame` for facts of both streams, some with equal times      |
| `get_entity`         | each declaration's test file, on the test store | the entity by ID and by each alias, and not found for a deleted one                     |
| `neighbourhood`      | the review and the thread declaration tests     | a walk from a pull request returns its reviews, and its threads                         |
| hub links            | the issue declaration test                      | a walk from an issue leaves the repository out, and returns it with `includeHubs`       |
| e2e journey          | the CLI's e2e folder                            | the API returns a pull request's review, thread and issue comment from the host's files |

- Write separate unit tests for a new object, a losing fact, a deletion, each alias and the link.
  Also write separate unit tests for a reply's thread ID, a review fact that leaves the pull request
  row alone, an issue comment that waits and a pull request fact that links the waiting comments.
- Only the e2e journey checks that `neighbourhood` joins the `link` tables of several consumer files
  and that scriptc compiles each entry file. The test store runs without compiled modules and uses
  one shared `link` table.
- The e2e setup waits for each entry in `e2eReadConsumers` to reach the end of its listed stream.
  Add each consumer of this design to that list, once for each stream the consumer reads.

## Stages

Follow these steps in each stage and leave `main` working after each one.

- Register the stage's consumers with the plug-in and document the kinds they build in the
  [GitHub package README](../../packages/source-github/README.md).
- Run `bun run schema:generate` to write
  [the glue](https://github.com/zgeoff/pepys/blob/030102b/docs/architecture/consumers/plug-ins-and-build.md#the-glue)
  for the stage's consumers.
- Refresh the "accepts the stub deployment" case by following
  [The consumers.json case file](../../.claude/skills/project-testing/SKILL.md#the-consumersjson-case-file).
  The stub deployment includes the GitHub plug-in, so its `consumers.json` changes for each consumer
  added to the plug-in.

1. The `in_repository` link type, the pull request consumer's link and merge commit alias, and
   `github_repository`.
2. `github_issue`, with the hub link test.
3. `github_pull_request_review`, with the `neighbourhood` test of reviews.
4. `github_review_comment` and `github_review_thread`, with the `neighbourhood` test of threads and
   the e2e journey.
5. `github_issue_comment` with its parent table, and the issue comment in the e2e journey.

## Builder decides

- Name the files and constants, and choose the helper functions for each entry file.
- Choose which other payload fields need columns for queries.
- Set the maximum title length for comment rows.
- Land each stage in one pull request or several.

## Out of scope

- A link from a review comment to its review. Store the review ID in `review_id`.
- `in_repository` links from releases, reviews, comments and threads.
- A backfill of repositories. Write a row to `github_repository` only for a repository with a
  `repository` event.
- A deletion mark for a thread whose every comment is deleted, and for an issue that moves to
  another repository.
- A link from a comment or a description to an issue or pull request that its text mentions, such as
  `acme/api#412`.

## Open questions

- **Does a stored reply ever answer another reply?** In `facts.github.review_comment`, count the
  replies whose `in_reply_to_id` points to a comment that also has an `in_reply_to_id`. GitHub's API
  creates a reply only on a thread's first comment. Until the count is known, treat `in_reply_to_id`
  as the ID of the first comment, following [Review threads](#review-threads).
- **Does a dismissal change `pull_request.updated_at`?** For each stored review that has both facts,
  compare `pull_request.updated_at` in the `submitted` and `dismissed` facts. When the times match
  and the `submitted` fact comes later in the stream, the `submitted` fact wins. Until the
  comparison is done, rely on the rule that the consumer never changes a stored `dismissed` state.
