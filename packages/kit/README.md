<div align="center">
  <h1>@pepys/kit</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/kit"><img src="https://img.shields.io/npm/v/@pepys/kit" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/consumers/plug-ins-and-build.md">Plug-ins and the build</a>
  </p>
</div>

**kit** is how you write a pepys plug-in: declare your sources, tables, consumers and queries, and
pepys builds the rest.

## Install

```sh
bun add @pepys/kit
bun add zod@"$(npm view @pepys/kit dependencies.zod)"
bun add -d @types/bun typescript
```

Install the zod version that the kit pins: a schema from another zod version fails the type check of
a `define*` call. Then set the [compiler options](#configuration).

## Usage

Declare a plug-in in its own file, with each consumer's code in its `entry` file:

```ts
import {
  defineConsumer,
  defineDeployment,
  defineFactFamily,
  definePlugin,
  defineQuery,
  defineSource,
  defineTable,
  entityIDSchema,
  receiveFactBatch,
} from '@pepys/kit';
import { z } from 'zod';

const bookFamily = defineFactFamily({
  stream: 'facts.shelf.book',
  api: 'shelf/1',
  entityKind: 'shelf:book',
  types: { 'shelf.book.shelved': z.object({ title: z.string() }) },
});

export const shelfSource = defineSource({
  name: 'shelf',
  families: [bookFamily],
  live: receiveFactBatch({
    route: '/shelf/facts',
    check: { kind: 'token', header: 'authorization', secretEnv: 'SHELF_TOKEN' },
  }),
});

export const shelfBookConsumer = defineConsumer({
  name: 'shelf_book',
  entry: new URL('consumers/shelf-book.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [bookFamily.stream] },
  tables: {
    shelf_book: defineTable({
      columns: { id: { kind: 'entityID' }, title: { kind: 'text' } },
      primaryKey: ['id'],
      indexes: [],
    }),
  },
  entityViews: [],
  reads: [],
  links: [],
});

export const shelfTitleQuery = defineQuery({
  name: 'shelf_title',
  description: 'The title of one book.',
  input: z.object({ id: entityIDSchema }),
  output: z.object({ title: z.string() }),
  reads: [shelfBookConsumer],
  handler: async ({ db, input }) =>
    db
      .selectFrom('shelf_book')
      .select('title')
      .where('id', '=', input.id)
      .executeTakeFirstOrThrow(),
});

export const shelfPlugin = definePlugin({
  name: 'shelf',
  sources: [shelfSource],
  consumers: [shelfBookConsumer],
  queries: [shelfTitleQuery],
});
```

List it in a deployment, in another file:

```ts
// deployment.ts
export const deployment = defineDeployment({ name: 'home', plugins: [shelfPlugin] });
```

Check a deployment before you run it:

```ts
const checked = checkDeployment(deployment); // { ok: true, value }, or { ok: false, failure } with a list of faults
const routes = listReceiveRoutes(deployment); // [{ source, route, check, reach, stores }]
hostTableNames.includes('entity'); // the table names a consumer may not declare
```

Build and read IDs:

```ts
buildEntityID({ source: 'github', kind: 'pull_request', id: '9001' }); // { ok: true, value: ... }
parseEntityID('github:user:583231'); // { ok: true, value: { source, kind, id } }
isEntityID(text); // narrows text to EntityID
z.object({ id: entityIDSchema }); // a query field that takes only an entity ID

buildEventFactID({ source: 'ledger', event: 'evt-3c1d' }); // 'event:ledger:evt-3c1d'
buildWebhookFactID({ source: 'github', deliveryID: 'd-4f1c' }); // 'webhook:github:d-4f1c'
buildObservationFactID({ source: 'gmail', entity, sourceUpdateTime: '2026-10-24T01:02:03Z' });
buildEnrichmentFactID({ job: 'summarise', jobVersion: '3', inputHash: 'ab12' });
buildManualFactID(clientID, requestID); // 'manual:<sha-256>'

parseStreamName('facts.github.pull_request'); // { ok: true, value: { source, family } }
toStreamName(bookFamily.stream); // a StreamName
toStreamOffset(7); // a StreamOffset
```

Declare link types, and check links, facts and deliveries:

```ts
// put it in a consumer's links
const cites = defineLinkType({
  name: 'cites',
  from: ['shelf:book'],
  to: ['shelf:book'],
  hub: false,
});
const registry = checked.ok ? buildLinkRegistry(checked.value.linkTypes) : null; // link type name → declaration
findLinkProblem(consumer, link); // undefined, or { kind: 'not-declared' | 'wrong-kind' | ... }
parseFactEnvelope(json); // { ok: true, value: envelope }, or { ok: false, failure: ZodError }
readFactBatch({ headers, body }, shelfSource); // { kind: 'batch' | 'ignored' | 'refused', ... }
isDeliveryAuthentic(check, secret, headers, body); // true when the signature or token matches
```

Log, and send facts from your own code:

```ts
import { createFactBatchSender } from '@pepys/kit/send';

const log = createLogger(process.stderr); // one JSON line per log.warn() or log.error()

const send = createFactBatchSender({ source: shelfSource, url, secret });
const sent = await send([{ type: 'shelf.book.shelved', event: 'e-1', entity, at, payload }]);
// { ok: true, value: { stored: 1 } }, or a failure of kind 'refused' or 'retry'
```

`pepys build` writes each consumer's glue with `@pepys/kit/generators`, so a plug-in never imports
`generateBoundaryGlue`, `generateSqliteSchema` or `toPascalCase` itself.

## Features

- **[Plug-ins](../../docs/architecture/consumers/plug-ins-and-build.md#what-a-plug-in-declares):**
  declare what a plug-in brings, and `pepys build` writes the glue.
- **[An append-only fact log](../../docs/architecture/ingest/fact-log.md):** a source sends facts,
  records of what happened that pepys never changes.
- **[Signed deliveries](../../docs/architecture/ingest/ingest.md#a-delivery-step-by-step):**
  `createFactBatchSender` sends each batch with the proof its route checks: an HMAC signature or the
  bearer secret.
- **Typed IDs:** entity, fact and stream IDs are branded types, built and checked by the kit. Use
  `entityIDSchema` for each ID field of a query's input and output; an MCP client sees it as a plain
  string. In a consumer, build IDs with the functions of its own boundary file: `pepys build`
  compiles a consumer from its package's `src/` alone.

## Configuration

Your compiler checks the kit's source with your `tsconfig.json`, so set at least these options:

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "lib": ["ESNext"],
    "module": "Preserve",
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "strict": true,
    "skipLibCheck": true,
    "types": ["bun"]
  }
}
```

## Documentation

Read the [pepys docs](../../docs/README.md) for each part of pepys, and
[Plug-ins and the build](../../docs/architecture/consumers/plug-ins-and-build.md) for what a plug-in
declares.
