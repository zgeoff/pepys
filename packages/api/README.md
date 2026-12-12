<div align="center">
  <h1>@pepys/api</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/api"><img src="https://img.shields.io/npm/v/@pepys/api" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

Use **api** to serve your pepys deployment's queries as typed oRPC calls and as MCP tools behind the
API's own OAuth server.

## Install

```sh
bun add @pepys/api @orpc/client@2.0.0-beta.52
```

## Usage

Serve your deployment's queries from an entry file.
[Restrict `/rpc` to trusted callers](../../docs/architecture/reads/access.md#rpc-access-at-the-deployment)
because callers need no credentials.

```ts
// serve-api.ts
import { serveAPI } from '@pepys/api';
import { deployment } from './deployment.ts';

serveAPI({ deployment, environment: process.env, argv: process.argv.slice(2) });
```

```sh
PEPYS_STORE_DIR=./store bun serve-api.ts
```

Call the queries with a typed client.

```ts
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { DeploymentClient } from '@pepys/api';
import type { deployment } from './deployment.ts';

const api: DeploymentClient<typeof deployment> = createORPCClient(
  new RPCLink({ url: '/rpc', origin: 'http://127.0.0.1:8081' }),
);

const pullRequest = await api.get_entity({ id: 'github:pull_request:9001' });
```

## Features

- **[Typed queries](../../docs/architecture/overview.md#query-answers-and-access):** Use
  `DeploymentClient` to type a client that calls core and plug-in queries at `/rpc`.
- **[MCP tools](../../docs/architecture/reads/access.md):** Set `PEPYS_API_PUBLIC_URL` and
  `PEPYS_AUTH_DIR` to serve the same queries at `/mcp` behind the API's own OAuth server.
- **[Admin commands](../../docs/runbooks/serving-mcp.md#3-add-a-client):** Run `passkeys`, `clients` and `grants` from the same entry file to manage the
  OAuth server.
- **A single binary:** compile the entry with `bun build --compile`. Import `@pepys/api` before any
  other package that loads the MCP SDK, or the binary exits at start with
  `undefined is not a constructor (evaluating 'new ZodLazy(...)')`.

## Documentation

Read about [the API's queries](../../docs/architecture/overview.md#query-answers-and-access) and
[how callers sign in to `/mcp`](../../docs/architecture/reads/access.md#mcp-read-access).

[pepys docs](../../docs/README.md)
