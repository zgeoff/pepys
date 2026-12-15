<div align="center">
  <h1>pepys</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a> •
    <a href="./docs/runbooks/deploying.md">Deploying</a> •
    <a href="./docs/architecture/overview.md">Architecture</a>
  </p>
</div>

**pepys** keeps your work as facts and weaves them into one graph, so you can ask what's waiting on
you, across everything.

Like its namesake, it writes everything down and never rewrites a line. Every table it builds can be
thrown away and replayed from the facts.

## Install

```sh
bun add --exact @pepys/kit @pepys/ingest @pepys/api @pepys/cli @pepys/source-github
```

Download `pepys-host-linux-x64` from the [release](https://github.com/zgeoff/pepys/releases) that
matches your installed `@pepys/*` packages, and set `PEPYS_HOST_BIN` to its path. pepys also needs
an s2-lite server and an object storage bucket. Set up both with the
[deploying runbook](./docs/runbooks/deploying.md).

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

- **[One graph](./docs/architecture/reads/entities-and-links.md):** a pull request, its release and
  its deploy link up, and `neighbourhood` walks the links.
- **[Typed and MCP, from one declaration](./docs/architecture/overview.md#query-answers-and-access):**
  each query is an oRPC route at `/rpc`, and each tool the deployment enables is an MCP tool at
  `/mcp`.
- **[Consumers in WebAssembly](./docs/decisions/0005-consumers-compile-to-webassembly.md):** write
  them in TypeScript, and the build refuses anything that isn't deterministic.
- **[Upgrades with no downtime](./docs/architecture/store/consumer-versions.md):** `pepys up`
  replays a new version beside the live one, then swaps.
- **[Plug-ins in your own repo](./packages/kit/README.md):** a plug-in needs only the published
  packages, and `@pepys/testing` runs it with no host and no network.
- **[Passkeys at the door](./docs/runbooks/serving-mcp.md):** `/mcp` sits behind pepys's own OAuth
  server, and you sign in with a passkey.

## Packages

- [`@pepys/kit`](./packages/kit/README.md) declares a plug-in or a deployment.
- [`@pepys/testing`](./packages/testing/README.md) tests a plug-in on an in-memory store.
- [`@pepys/cli`](./packages/cli/README.md) builds the consumers and starts a deployment.
- [`@pepys/api`](./packages/api/README.md) serves typed queries over the store.
- [`@pepys/ingest`](./packages/ingest/README.md) receives facts and writes the log.
- [`@pepys/source-github`](./packages/source-github/README.md) and
  [`@pepys/source-telemetry`](./packages/source-telemetry/README.md) are the plug-ins.
- [`@pepys/telemetry-forwarder`](./packages/telemetry-forwarder/README.md) sends your coding agents'
  telemetry to ingest.
- [`@pepys/contract`](./packages/contract/README.md) is the oRPC contract for calling the core
  queries from a typed client.
- [`@pepys/schema`](./packages/schema/README.md) defines the schema of `consumers.json`.
- [`@pepys/store-turso`](./packages/store-turso/README.md) is the Kysely dialect for Turso
  databases.

## Documentation

Read [docs/](./docs/README.md) for the architecture, the decisions and the runbooks, and
[AGENTS.md](./AGENTS.md) for the checks and the rules for working in this repo.
