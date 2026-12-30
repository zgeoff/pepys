import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStoreReader } from '../../store-reader/create-store-reader.ts';
import { quayNoticeConsumer } from './quay-plugin.ts';
import { seedQuayNotices } from './seed-quay-notices.ts';

async function setupTest() {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-quay-'));

  const store = createStoreReader({ storeDirectory });

  onTestFinished(async () => {
    await store.close();

    await rm(storeDirectory, { recursive: true, force: true });
  });

  return {
    storeDirectory,
    readTitles: () =>
      store.withConsumers([quayNoticeConsumer], (db) =>
        db.selectFrom('quay_notice').select('title').execute(),
      ),
  };
}

test('it replaces the rows of a version that it seeds again', async () => {
  const ctx = await setupTest();

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 3, title: 'Mend the lamp' }],
  });

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 3, title: 'Trim the wick' }],
  });

  const titles = await ctx.readTitles();

  expect(titles).toStrictEqual({ ok: true, value: [{ title: 'Trim the wick' }] });
});
