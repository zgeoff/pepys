import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import invariant from 'tiny-invariant';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { createFakeEncoder } from '../test-utils/create-fake-encoder.ts';
import { buildQuayDeployment } from '../test-utils/quay/build-quay-deployment.ts';
import { seedQuayNotices } from '../test-utils/quay/seed-quay-notices.ts';
import { collectIndexedKinds } from './collect-indexed-kinds.ts';
import { createIndexPass } from './create-index-pass.ts';
import { openSearchDB } from './open-search-db.ts';
import { removeUnindexedRecords } from './remove-unindexed-records.ts';

async function setupTest() {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-unindexed-'));

  const store = createStoreReader({ storeDirectory });
  const encoder = createFakeEncoder([]);

  const opened = await openSearchDB(join(storeDirectory, 'search.db'), encoder.id);

  invariant(opened.ok, 'a new index opens');

  const read = opened.value.read;
  const write = opened.value.write;

  onTestFinished(async () => {
    await read.close();
    await write.close();
    await store.close();

    await rm(storeDirectory, { recursive: true, force: true });
  });

  const kinds = collectIndexedKinds(buildQuayDeployment());

  return {
    storeDirectory,
    db: write,
    kinds,

    // fills the index from the store, as the running API does
    runPass: () =>
      createIndexPass({ store, encoder, db: write, kinds })(new AbortController().signal),
    readIndex: async () => {
      const statement = await read.prepare(
        'select item.id, vector.id as vector_id from item left join vector on vector.id = item.id',
      );

      const rows: unknown = await statement.all();

      return rows;
    },
  };
}

test('it keeps a record of a kind and field that are still indexed', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  await ctx.runPass();

  await removeUnindexedRecords(ctx.db, ctx.kinds);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([{ id: 'quay:notice:1', vector_id: 'quay:notice:1' }]);
});

test('it removes a record of a kind that is no longer indexed', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  await ctx.runPass();

  await removeUnindexedRecords(ctx.db, []);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([]);
});

test('it removes a record whose text now comes from another field', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp', body: 'The wick is short.' }],
  });

  await ctx.runPass();

  await removeUnindexedRecords(
    ctx.db,
    ctx.kinds.map((kind) => ({ ...kind, field: 'summary' })),
  );

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([]);
});
