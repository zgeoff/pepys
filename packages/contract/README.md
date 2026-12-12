<div align="center">
  <h1>@pepys/contract</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/contract"><img src="https://img.shields.io/npm/v/@pepys/contract" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**contract** is the oRPC contract you use to call the pepys core queries from a typed client.

## Install

```sh
bun add @pepys/contract @orpc/client@2.0.0-beta.52 @orpc/contract@2.0.0-beta.52
```

## Usage

```ts
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import type { CoreContract } from '@pepys/contract';

const api: ContractRouterClient<CoreContract> = createORPCClient(
  new RPCLink({ url: '/rpc', origin: 'http://127.0.0.1:8081' }),
);

const around = await api.neighbourhood({ id: 'github:pull_request:9001' });
```

## Features

- **[The core queries](../../docs/architecture/reads/entities-and-links.md):** Use `CoreContract` to
  type your client and `coreContract` to find the query routes and their input and output schemas.

## Documentation

See [Entities and links](../../docs/architecture/reads/entities-and-links.md) for how the core
queries read entities and walk links.

[pepys docs](../../docs/README.md)
