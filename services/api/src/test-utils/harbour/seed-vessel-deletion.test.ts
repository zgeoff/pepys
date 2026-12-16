import { expect, test } from 'bun:test';
import {
  DummyDriver,
  Kysely,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from 'kysely';
import { seedVesselDeletion } from './seed-vessel-deletion.ts';

test('it issues one delete of every row of the vessel table', async () => {
  const statements: string[] = [];

  const db = new Kysely<{ harbour_vessel: { id: string } }>({
    dialect: {
      createAdapter: () => new SqliteAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (connection) => new SqliteIntrospector(connection),
      createQueryCompiler: () => new SqliteQueryCompiler(),
    },
    log: (event) => {
      statements.push(event.query.sql);
    },
  });

  await seedVesselDeletion(db);

  expect(statements).toStrictEqual(['delete from "harbour_vessel"']);
});
