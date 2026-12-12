<div align="center">
  <h1>@pepys/kysely-turso</h1>

  <p>
    <a href="https://www.npmjs.com/package/@pepys/kysely-turso"><img src="https://img.shields.io/npm/v/@pepys/kysely-turso" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**kysely-turso** is a Kysely dialect for Turso databases on Bun.

## Install

```sh
bun add @pepys/kysely-turso kysely @tursodatabase/database
```

## Usage

```ts
import { createTursoDialect } from '@pepys/kysely-turso';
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

- **Any Turso database:** pass a function that opens a `@tursodatabase/database` database.
- **Used by pepys:** the pepys API and its test store read
  through it.

## Documentation

Read [Query snapshots](../../docs/architecture/reads/query-snapshots.md) for the store reader that uses this dialect.
