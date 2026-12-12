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

**api** serves your pepys deployment's queries, typed over oRPC and as MCP tools behind its own
OAuth server.

## Install

```sh
bun add @pepys/api @orpc/client@2.0.0-beta.52
```

## Usage

Serve your deployment's queries from an entry file. When you enable OAuth for `/mcp`,
[restrict `/rpc` to trusted callers](../../docs/architecture/reads/access.md#rpc-access-at-the-deployment).

```ts
// serve-api.ts
import { serveAPI } from '@pepys/api';
import { deployment } from './deployment.ts';

serveAPI({ deployment, environment: process.env, argv: process.argv.slice(2) });
```

```sh
PEPYS_STORE_DIR=./store bun serve-api.ts
```

Call them with a typed client:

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

- **[Typed queries](../../docs/architecture/overview.md#query-answers-and-access):** the core queries and each plug-in's,
  at `/rpc`, with `DeploymentClient` to type a client.
- **[MCP tools](../../docs/architecture/reads/access.md):** the same queries at `/mcp`,
  behind the API's own OAuth server, once you set `PEPYS_API_PUBLIC_URL` and `PEPYS_AUTH_DIR`.
- **Admin commands:**
  `passkeys`, `clients` and `grants` manage the OAuth server from the same entry.
- **A single binary:** compile the entry with `bun build --compile`. Import `@pepys/api` before any
  other package that loads the MCP SDK, or the binary exits at start with
  `undefined is not a constructor (evaluating 'new ZodLazy(...)')`.

## Documentation

Read [the API](../../docs/architecture/overview.md#query-answers-and-access) for the queries, and
[MCP read access](../../docs/architecture/reads/access.md#mcp-read-access) for the sign-in in front of
`/mcp`.
