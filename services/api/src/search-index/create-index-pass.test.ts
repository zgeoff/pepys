import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import invariant from 'tiny-invariant';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { createFakeEncoder } from '../test-utils/create-fake-encoder.ts';
import { buildQuayDeployment } from '../test-utils/quay/build-quay-deployment.ts';
import { quayNoticeConsumer } from '../test-utils/quay/quay-plugin.ts';
import { seedQuayNotices } from '../test-utils/quay/seed-quay-notices.ts';
import { collectIndexedKinds } from './collect-indexed-kinds.ts';
import { createIndexPass } from './create-index-pass.ts';
import { openSearchDB } from './open-search-db.ts';

async function setupTest() {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-index-'));

  const store = createStoreReader({ storeDirectory });
  const encoder = createFakeEncoder([['lamp'], ['boat', 'ship']]);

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

  const createPass = (fields: readonly string[] = ['body']) =>
    createIndexPass({
      store,
      encoder,
      db: write,
      kinds: collectIndexedKinds(buildQuayDeployment(fields)),
    });

  return {
    storeDirectory,
    encoder,
    createPass,
    signal: new AbortController().signal,
    readIndex: async () => {
      const statement = await read.prepare('select id, title, body from item order by id');
      const rows: unknown = await statement.all();

      return rows;
    },
    removeCurrentVersion: () => rm(join(storeDirectory, quayNoticeConsumer.name, 'current')),
  };
}

test('it adds each record with its title and its body without HTML comments', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [
      { number: 1, title: 'Mend the lamp', body: '<!-- say why -->The wick is short.' },
      { number: 2, title: 'Paint the boat' },
    ],
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([
    { id: 'quay:notice:1', title: 'Mend the lamp', body: 'The wick is short.' },
    { id: 'quay:notice:2', title: 'Paint the boat', body: '' },
  ]);
});

test('it changes and removes records that the consumer changed and dropped', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [
      { number: 1, title: 'Mend the lamp' },
      { number: 2, title: 'Paint the boat' },
    ],
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Trim the wick', updatedAt: '2026-11-02T08:00:00Z' }],
  });

  await pass(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([{ id: 'quay:notice:1', title: 'Trim the wick', body: '' }]);
});

test('it keeps the vector of a record whose update time alone moved', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp', updatedAt: '2026-11-02T08:00:00Z' }],
  });

  await pass(ctx.signal);

  expect(ctx.encoder.records).toStrictEqual(['Mend the lamp']);
});

test('it reads changed text at an unchanged update time on the first pass after a start', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const before = ctx.createPass();

  await before(ctx.signal);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Trim the wick' }],
  });

  const afterStart = ctx.createPass();

  await afterStart(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([{ id: 'quay:notice:1', title: 'Trim the wick', body: '' }]);
});

test('it reads every record again when the consumer has a new version', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    version: 'v2',
    notices: [{ number: 1, title: 'Mend the lamp', body: 'The wick is short.' }],
  });

  await pass(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([
    { id: 'quay:notice:1', title: 'Mend the lamp', body: 'The wick is short.' },
  ]);
});

test('it leaves the records of a consumer with no current version', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  await ctx.removeCurrentVersion();

  await pass(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([{ id: 'quay:notice:1', title: 'Mend the lamp', body: '' }]);
});

test('it removes the records of a kind whose search field a client can no longer read', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp', body: 'The wick is short.' }],
  });

  const exposed = ctx.createPass();

  await exposed(ctx.signal);

  const hidden = ctx.createPass([]);

  await hidden(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toStrictEqual([]);
});

test('it adds more records than one batch holds', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: Array.from({ length: 51 }, (_, index) => ({
      number: index + 1,
      title: `Notice ${index + 1}`,
    })),
  });

  const pass = ctx.createPass();

  await pass(ctx.signal);

  const index = await ctx.readIndex();

  expect(index).toBeArrayOfSize(51);
});
