<div align="center">
  <h1>@pepys/ingest</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/ingest"><img src="https://img.shields.io/npm/v/@pepys/ingest" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**ingest** takes in each source's deliveries, checks them, and appends their facts to the pepys fact
log.

## Install

```sh
bun add @pepys/ingest
```

## Usage

Serve a deployment's receive routes from an entry file:

```ts
// serve-ingest.ts
import { serveIngest } from '@pepys/ingest';
import { deployment } from './deployment.ts';

await serveIngest({ deployment, environment: process.env });
```

Run it with the S2 settings, and each secret its routes name:

```sh
export PEPYS_S2_ACCESS_TOKEN  # the S2 access token, set in your shell beforehand
PEPYS_S2_ENDPOINT=http://127.0.0.1:8090 PEPYS_S2_BASIN=pepys bun serve-ingest.ts
```

## Features

- **[Checked deliveries](../../docs/architecture/ingest/ingest.md):** each route checks its
  delivery's signature or token before it appends a fact.
- **[Sender routes](../../docs/architecture/ingest/ingest.md#sender-routes):** a sender route checks
  a worker machine's identity token, through `@impz/client/identity`, in place of the shared secret.
- **No listener needed:** `createIngest` returns the routes as one `handleRequest` function, with
  `runPull` and `resyncMarks`.
- **[Swappable storage](../../docs/architecture/ingest/fact-log.md):** the fact log runs on S2 or in
  memory, and the blob store on Garage or a local folder.

## Documentation

Read [Ingest](../../docs/architecture/ingest/ingest.md) for the routes and the delivery check, and
[the fact log](../../docs/architecture/ingest/fact-log.md) for the streams ingest appends to.
