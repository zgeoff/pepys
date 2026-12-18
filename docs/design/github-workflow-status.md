# GitHub workflow status

pepys stores a fact for each finished GitHub Actions run, and no consumer reads them, so nobody can
ask pepys whether a repo's default branch is passing. A new consumer in the GitHub plug-in keeps the
newest result of each workflow on each repo's default branch, in one row for push runs and one for
scheduled runs. Its first reader is the boxxy plug-in in zgeoff/hq that reports a repo's broken main
branch. That plug-in reads the rows through the [change feed](../architecture/reads/change-feed.md).

## Shape

```mermaid
flowchart LR
  github[GitHub] -->|a run finished| ingest
  ingest -->|facts.github.workflow_run| consumer[github_workflow_status]
  consumer --> table[(one row per repo, workflow and event)]
  table --> feed[change feed]
```

## Contracts

```text
github_workflow_status
  id                entityID    github:workflow_status:<GitHub's repository ID>:<event>:<workflow path>
  repository_id     entityID    github:repo:<GitHub's repository ID>
  repository        text        owner/name, as the newest run gave it
  workflow_path     text        such as .github/workflows/main.yml, with no @<ref> after it
  event             text        push or schedule
  state             text        passing or failing
  run_id            integer     the newest run that passed or failed
  run_number        integer
  run_attempt       integer
  run_url           text
  head_sha          text
  run_started_at    timestamp   when this attempt started
  completed_at      timestamp   the run's updated_at: GitHub sends no finish time
  last_passing_sha  text, null  the commit of the last passing run the row took; null when none
  failing_since     timestamp, null   completed_at of the first failing run the row took since
```

```ts
// One failed push run on main, as the consumer's change log holds it:
// {
//   id: 'github:workflow_status:771234:push:.github/workflows/main.yml',
//   repository: 'wren/kite', event: 'push', state: 'failing', run_number: 205, run_attempt: 1,
//   head_sha: 'a4c8d84…', last_passing_sha: 'f8d0957…', failing_since: '2026-12-17T16:51:23Z', …
// }
```

## Constraints

- A run counts only when its event is `push` or `schedule`, and its branch is the repo's default
  branch.
- A `success` conclusion sets `passing`. `failure`, `timed_out` and `startup_failure` set `failing`.
  Every other conclusion, such as `cancelled`, changes nothing.
- A run changes the row only when its `run_number`, then its `run_attempt`, is higher than the
  row's.
- A passing run sets `last_passing_sha` to its own commit, and clears `failing_since`.
- A failing run keeps `last_passing_sha`, and sets `failing_since` only when the row was passing or
  new.
- A second fact for the same run and attempt changes nothing.
- The row has an entity view of the kind `github:workflow_status`, so `get_entity` finds it.

## Designer's calls and assumptions

- **Push runs and scheduled runs have a row each.** A scheduled run can run jobs that a push run
  skips, so a passing push doesn't show that those jobs pass. One row per workflow would turn green
  too early.
- **A run started by hand doesn't count.** A person can start a run with only some of its jobs.
- **Assumes GitHub sends pepys `workflow_run` events for every repo the owner wants to follow.**
  pepys's [source sync](../architecture/facts/source-sync.md) accepts the event, and nothing shows
  that production receives it. Before you deploy the consumer, compare the repos in the stream's
  newest production facts with the repos that cloud lists for boxxy. When the stream is empty or a
  repo is missing, ask the owner to turn on the "Workflow run" event of the GitHub App, or to
  install the App on that repo.

## Accepted risks

- **A late event leaves `last_passing_sha` or `failing_since` a little wrong.** The row ignores an
  older run that arrives after a newer one, so either column can miss it. A reader then has a longer
  list of commits to look through, and the next passing run corrects both.
- **A row shows an old result after GitHub drops an event.** The hourly recovery pull fetches a
  failed delivery, and the workflow's next run corrects the row.
- **A workflow that is deleted or renamed while it fails stays `failing`.** A reader sees an old
  `completed_at`. Nothing removes the row.

## Builder decides

- The columns that get an index.
- How the consumer reads the workflow path out of the payload.

## Out of scope

- Which jobs of a run failed. GitHub doesn't send them with this event.
- Runs on pull requests and other branches.
