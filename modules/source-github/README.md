<div align="center">
  <h1>@pepys/source-github</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/source-github"><img src="https://img.shields.io/npm/v/@pepys/source-github" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/facts/source-sync.md">Source sync</a>
  </p>
</div>

**source-github** brings GitHub into pepys, so you can ask when each pull request merged, released
and deployed.

## Install

```sh
bun add @pepys/source-github @pepys/kit
bun add -d @pepys/cli
```

Install zig and wasm-tools too. The build compiles each consumer with them.

## Usage

Add the plug-in to a deployment, then build its consumers:

```ts
// deployment.ts
import { defineDeployment } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';

export const deployment = defineDeployment({ name: 'home', plugins: [githubPlugin] });
```

```sh
bunx pepys build deployment.ts --out build
```

## Features

- **[Webhook facts](../../docs/architecture/facts/source-sync.md):** `githubPlugin` receives
  GitHub's webhook deliveries as facts.
- **Tables:** its consumers, such as `githubPullRequestConsumer`, build tables of pull requests,
  releases, commits, deploys and the status of each workflow.
- **[Workflow status](#workflow-status):** `githubWorkflowStatusConsumer` keeps the newest result of
  each workflow on a repo's default branch.
- **[The delivery query](../../apps/cli/e2e/journey-three-plugins.test.ts):** To read merge, release
  and deploy times for each pull request in your own query, pass
  [`githubDelivery.consumers`](./src/queries/github-delivery.test.ts) as its `reads`. Run
  `select(input).execute(db)` and give the result's `rows` to `parse`.

## Workflow status

The `github_workflow_status` table has one row for each workflow of a repo and each of its `push`
runs and `schedule` runs, with the newest result on the repo's default branch. Its rows are entities
of the kind `github:workflow_status`, and the ID is
`github:workflow_status:<repository ID>:<event>:<workflow path>`. To read the rows as they change,
name the consumer in the `feeds` of your deployment, and follow its
[change feed](../../docs/architecture/reads/change-feed.md).

- The row of a push run and the row of a scheduled run are separate, because a scheduled run can run
  jobs that a push run skips. A passing push shows nothing about those jobs.
- A run counts when its event is `push` or `schedule` and its branch is the default branch in the
  run's payload. A run that a person started, or that a pull request started, changes nothing: a
  person can start a run with only some of its jobs.
- `success` sets `state` to `passing`. `failure`, `timed_out` and `startup_failure` set it to
  `failing`. Any other conclusion, such as `cancelled`, changes nothing.
- A run replaces the row only when its `run_number`, then its `run_attempt`, is higher than the
  row's. A repeated fact, and a run that arrives after a newer one, change nothing.
- A passing run sets `last_passing_sha` to its commit and clears `failing_since`. A failing run
  keeps `last_passing_sha`, and sets `failing_since` to its `completed_at` only when the row was
  passing or new.
- `completed_at` is the run's `updated_at`, because GitHub sends no finish time.
- `workflow_path` has no `@<ref>` after it.
- A run whose payload lacks a field that the row needs changes nothing.

GitHub must send the App's deliveries of the `workflow_run` event. Before you deploy the consumer,
compare the repos in the newest facts of `facts.github.workflow_run` with the repos you want to
follow. When the stream is empty or a repo is missing, turn on the "Workflow run" event of the
GitHub App, or install the App on that repo.

The table can be a little wrong in three cases:

- A run that arrives after a newer one leaves `last_passing_sha` or `failing_since` a little wrong.
  A reader sees a longer list of commits, and the next passing run corrects both.
- After GitHub drops an event, the row shows an old result until the hourly recovery pull fetches
  the failed delivery or the workflow runs again.
- A workflow that is deleted or renamed while it fails stays `failing`, with an old `completed_at`.
  Nothing removes its row.

The table has no data on which jobs of a run failed, because GitHub doesn't send them with the
event, and it has no data on runs of pull requests or other branches.

## Documentation

[pepys docs](../../docs/README.md)
