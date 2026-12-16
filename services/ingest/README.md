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

**ingest** appends facts from checked HTTP deliveries and source pulls to the pepys fact log.

## Install

```sh
bun add @pepys/ingest @zgeoff/std
```

## Usage

Call `serveIngest` in an entry file to serve a deployment's receive routes.

```ts
// serve-ingest.ts
import { serveIngest } from '@pepys/ingest';
import { systemClock } from '@zgeoff/std';
import { deployment } from './deployment.ts';

await serveIngest({ deployment, environment: process.env, clock: systemClock, fetch });
```

Run the entry file with the S2 settings and every secret the routes require.

```sh
export PEPYS_S2_ACCESS_TOKEN  # the S2 access token, set in your shell beforehand
PEPYS_S2_ENDPOINT=http://127.0.0.1:8090 PEPYS_S2_BASIN=pepys bun serve-ingest.ts
```

## Features

- **[Checked deliveries](../../docs/architecture/reads/access.md#sender-proof-at-ingest):** each
  route checks the delivery's signature or token before appending a fact.
- **[Sender routes](../../docs/architecture/reads/access.md#sender-proof-at-ingest):** use a worker
  machine's identity token in place of the shared secret. The route checks the token through
  `@impz/client/identity`.
- **No listener needed:** call
  [`createIngest`](../../testing/testing/src/fact-log/apply-fact-log.test.ts) to get one
  `handleRequest` function for the routes, along with `runPull` and `resyncMarks`.
- **[Fact log and blob stores](./src/index.ts):** use [S2](./e2e/runtime-fact-log-s2.test.ts) or
  [memory](../../testing/testing/src/fact-log/apply-fact-log.test.ts) for the
  [fact log](../../docs/architecture/facts/fact-log.md). Use the separate blob store adapters for
  [Garage](./e2e/runtime-blob-store-garage.test.ts) and
  [local folders](./src/blob-store/local-folder/create-local-folder-blob-store.test.ts). Ingest
  rejects batches with blobs.

## Documentation

[pepys docs](../../docs/README.md)
