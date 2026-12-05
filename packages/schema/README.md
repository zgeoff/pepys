<div align="center">
  <h1>@pepys/schema</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/schema"><img src="https://img.shields.io/npm/v/@pepys/schema" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**schema** holds the types and the strict schema of `consumers.json`, the manifest that
`pepys build` writes and the pepys services read.

## Install

```sh
bun add @pepys/schema
```

To write a plug-in, you need only [`@pepys/kit`](../kit/README.md).

## Usage

```ts
import { consumerBuildManifestSchema } from '@pepys/schema';

const json = await Bun.file('build/consumers.json').json();
const manifest = consumerBuildManifestSchema.parse(json);
```

## Features

- **[A strict manifest](../../docs/architecture/consumers/plug-ins-and-build.md#consumersjson):**
  `consumerBuildManifestSchema` refuses any field it doesn't know.
- **Shared types:** the types of a consumer's execution and of the link registry.
- **[Store types](../../docs/decisions/0010-kysely-for-api-queries.md):** the Kysely type generator
  for the store schema.

## Documentation

Read [Plug-ins and the build](../../docs/architecture/consumers/plug-ins-and-build.md) for
`consumers.json` and the build that writes it.
