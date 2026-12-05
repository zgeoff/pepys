<div align="center">
  <h1>@pepys/testing</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/testing"><img src="https://img.shields.io/npm/v/@pepys/testing" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**testing** runs your pepys plug-in's consumers and queries in memory, so you can test a plug-in
with no host and no network.

## Install

```sh
bun add -d @pepys/testing
```

Set the compiler options from the [kit's README](../kit/README.md#configuration).

## Usage

Apply facts, then test a query on the rows your consumers wrote from them:

```ts
import { expect, test } from 'bun:test';
import { createTestStore } from '@pepys/testing';
import { shelfPlugin, shelfSource, shelfTitleQuery } from './shelf-plugin.ts';

test('it answers a query from the row that a shelved fact gives', async () => {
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

  const answer = await store.query(shelfTitleQuery, { id: 'shelf:book:atlas' });

  expect(answer).toStrictEqual({ title: 'The Coral Atlas' });
});
```

Read what the store holds, or seed rows directly:

```ts
await store.writeRows(shelfBookConsumer, 'shelf_book', [
  { id: entityIDSchema.parse('shelf:book:atlas'), title: 'Atlas' },
]);
const rows = await store.readRows('shelf_book');
const links = await store.readLinks();
```

Check that your consumers give the same rows for the facts in their given order and reversed, and
replay what ingest stored in a memory fact log:

```ts
const report = await applyInBothOrders({ plugins: [shelfPlugin], source: shelfSource, facts });
expect(report.isSame).toBe(true); // { given, reversed, isSame }

await applyFactLog(store, log, checkedDeployment); // applies what no earlier call applied
```

When the store refuses a batch, it throws `ApplyError`. Read its `failure` for the reason.

## Features

- **[Seed through the consumers](../../docs/architecture/consumers/plug-ins-and-build.md#the-test-store):**
  a query test fails when a consumer changes the rows the query reads.
- **[The host's rules](../../docs/architecture/consumers/plug-ins-and-build.md#the-test-store):**
  the store repeats the host's link check and scope replace. It proves nothing about the scriptc
  compile or the Rust host.
- **Core queries:** `store.reader` is a memory store reader, to test a core query.

## Documentation

Read [Plug-ins and the build](../../docs/architecture/consumers/plug-ins-and-build.md) for the
plug-in that the test store runs.
