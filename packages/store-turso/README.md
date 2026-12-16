<div align="center">
  <h1>@pepys/store-turso</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/store-turso"><img src="https://img.shields.io/npm/v/@pepys/store-turso" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**store-turso** is a Kysely dialect for Turso databases on Bun.

## Install

```sh
bun add @pepys/store-turso kysely @tursodatabase/database
```

## Usage

```ts
import { createTursoDialect } from '@pepys/store-turso';
import { connect } from '@tursodatabase/database';
import { Kysely } from 'kysely';

interface Tables {
  book: { id: string; title: string };
}

const db = new Kysely<Tables>({
  dialect: createTursoDialect({ database: () => connect('shelf.db') }),
});

await db.schema
  .createTable('book')
  .ifNotExists()
  .addColumn('id', 'text')
  .addColumn('title', 'text')
  .execute();

const books = await db.selectFrom('book').selectAll().execute();
```

## Features

- **Any Turso database:** Pass a function that opens the database with `@tursodatabase/database`.
- **Used by pepys:** The pepys API and its test store use this dialect to read data.

## Documentation

Read [Query snapshots](../../docs/architecture/reads/query-snapshots.md) to see which snapshots
queries read, or browse the [pepys documentation index](../../docs/README.md).
