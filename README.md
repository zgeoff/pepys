<div align="center">
  <h1>pepys</h1>

  <p>
    <a href="https://github.com/zgeoff/pepys/releases/latest"><img src="https://img.shields.io/github/v/release/zgeoff/pepys" alt="latest release"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a> •
    <a href="./docs/runbooks/deploying.md">Deploying</a> •
    <a href="./docs/architecture/overview.md">Architecture</a>
  </p>
</div>

**pepys** records your work as facts and links them in one graph. You can ask what needs your
attention across all your work.

pepys keeps every fact and never rewrites one. You can discard any table pepys builds and rebuild
it from the facts.

## Install

```sh
bun add --exact @pepys/kit @pepys/ingest @pepys/api @pepys/cli @pepys/source-github
```

Download the [host binary](./docs/runbooks/deploying.md#3-fetch-the-host) from the release that
matches your installed `@pepys/*` packages.
Use the [deploying runbook](./docs/runbooks/deploying.md) to install build tools, set up s2-lite and
its object storage bucket, and configure startup.

## Usage

### Declare a deployment

```ts
import { defineDeployment } from '@pepys/kit';
import { githubPlugin } from '@pepys/source-github';

export const deployment = defineDeployment({ name: 'home', plugins: [githubPlugin] });
```

```sh
bunx pepys build deployment.ts --out build
PEPYS_HOST_BIN=/path/to/pepys-host-linux-x64 bunx pepys start deployment.ts
```

### Ask it things

```ts
const api: DeploymentClient<typeof deployment> = createORPCClient(
  new RPCLink({ url: '/rpc', origin: 'http://127.0.0.1:8081' }),
);

const pullRequest = await api.get_entity({ id: 'github:pull_request:9001' });
```

### Test a plug-in

```ts
await using store = await createTestStore({ plugins: [shelfPlugin] });

await store.apply(shelfSource, [
  {
    type: 'shelf.book.shelved',
    event: 'evt-1',
    entity: 'shelf:book:atlas',
    at: '2026-11-01T08:00:00.000Z',
    payload: { title: 'The Coral Atlas' },
  },
]);

expect(await store.query(shelfTitleQuery, { id: 'shelf:book:atlas' })).toStrictEqual({
  title: 'The Coral Atlas',
});
```

## Features

- Use [`neighbourhood`](./docs/architecture/reads/entities-and-links.md) to follow links between a
  pull request, its release and its deploy.
- [Declare each query once](./docs/architecture/overview.md#query-answers-and-access). You can call
  the query through a typed oRPC route at `/rpc` and an MCP tool at `/mcp`.
- Write consumers in TypeScript and [compile them to WebAssembly](./docs/decisions/0005-consumers-compile-to-webassembly.md).
  The build rejects any consumer that isn't deterministic.
- Use [`pepys up`](./docs/architecture/store/consumer-versions.md) to upgrade without downtime.
  The command replays facts through the new version while the old one stays live, then switches
  to the new version.
- Build a plug-in in your own repo with only the published packages. Use `@pepys/testing` to run
  the plug-in without a host or a network connection.
- Sign in with a passkey to access `/mcp` through [pepys's own OAuth server](./docs/runbooks/serving-mcp.md).

## Packages

- Declare a plug-in or a deployment with [`@pepys/kit`](./packages/kit/README.md).
- Test a plug-in on an in-memory store with [`@pepys/testing`](./packages/testing/README.md).
- [`@pepys/cli`](./packages/cli/README.md) builds the consumers and starts a deployment.
- [`@pepys/api`](./packages/api/README.md) serves typed queries over the store.
- [`@pepys/ingest`](./packages/ingest/README.md) receives facts and writes the log.
- [`@pepys/source-github`](./packages/source-github/README.md) and
  [`@pepys/source-telemetry`](./packages/source-telemetry/README.md) are the plug-ins.

## Documentation

Read [docs/](./docs/README.md) for the architecture, the decisions and the runbooks, and
[AGENTS.md](./AGENTS.md) for the checks and the rules for working in this repo.
