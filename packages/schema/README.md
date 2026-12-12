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

**schema** defines the types and strict schema for `consumers.json`. When you run `pepys build`, the
command writes that manifest for the host to read.

## Install

```sh
bun add @pepys/schema
```

To write a plug-in, you need only [`@pepys/kit`](../kit/README.md).

## Usage

```ts
import { consumerBuildManifestSchema } from '@pepys/schema';

const json = await Bun.file('build/consumers/consumers.json').json();
const manifest = consumerBuildManifestSchema.parse(json);
```

## Features

- **[A strict manifest](../../docs/architecture/store/consumer-versions.md#version-identity):** Use
  `consumerBuildManifestSchema` to reject unknown manifest fields.
- **Shared types:** Use these types for consumer execution and the link registry.
- **[Store types](../../docs/decisions/0010-kysely-for-api-queries.md):** [Generate Kysely types](./src/generators/generate-kysely-types.test.ts) from
  the store schema.

## Documentation

See [Consumer versions](../../docs/architecture/store/consumer-versions.md) for how the build and
host use the manifest.

[pepys docs](../../docs/README.md)
