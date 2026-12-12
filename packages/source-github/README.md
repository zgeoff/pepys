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

- **[Webhook facts](../../docs/architecture/overview.md#delivery-and-replay):** `githubPlugin`
  receives GitHub's webhook deliveries as facts.
- **Tables:** its consumers, such as `githubPullRequestConsumer`, build tables of pull requests,
  releases, commits and deploys.
- **[The delivery query](../cli/e2e/journey-three-plugins.test.ts):** to read when each pull request merged, released and deployed from your own
  query, pass `githubDelivery.consumers` as its `reads`, run `select(input).execute(db)`, and give
  the result's `rows` to `parse`.

## Documentation

See [Source sync](../../docs/architecture/facts/source-sync.md) for how GitHub recovery and resync
pulls run.

[pepys docs](../../docs/README.md)
