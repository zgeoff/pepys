import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StoreReader } from '@pepys/kit';
import { z } from 'zod';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { harbourVesselConsumer } from '../test-utils/harbour/harbour-plugin.ts';
import { seedConsumerVersion, writeCurrentVersion } from '../test-utils/seed-consumer-version.ts';
import { FEED_PAGE_BYTES } from './constants.ts';
import { readFeedPage } from './read-feed-page.ts';

test('it serves an entry over the byte limit on its own', async () => {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-page-'));

  onTestFinished(() => rm(storeDirectory, { recursive: true, force: true }));

  const reader = createStoreReader({ storeDirectory });

  onTestFinished(() => reader.close());

  const large = 'x'.repeat(FEED_PAGE_BYTES + 1);

  await seedConsumerVersion({
    storeDirectory,
    consumer: harbourVesselConsumer,
    version: 'v1',
    changeLog: [
      { batch: 1, changes: JSON.stringify([large]) },
      { batch: 2, changes: '[]' },
    ],
  });

  await writeCurrentVersion(storeDirectory, harbourVesselConsumer, 'v1');

  const read = await readFeedPage(reader, {
    consumer: harbourVesselConsumer,
    version: 'v1',
    start: { kind: 'start' },
  });

  expect(read).toStrictEqual({
    ok: true,
    value: {
      kind: 'open',
      from: 0,
      tail: 2,
      entries: [{ batch: 1, changes: JSON.stringify([large]) }],
    },
  });
});

test('it measures one entry past the page and loads only the entries that it serves', async () => {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-page-'));

  onTestFinished(() => rm(storeDirectory, { recursive: true, force: true }));

  const reader = createStoreReader({ storeDirectory });

  onTestFinished(() => reader.close());

  const large = 'x'.repeat(FEED_PAGE_BYTES * 0.4);

  await seedConsumerVersion({
    storeDirectory,
    consumer: harbourVesselConsumer,
    version: 'v1',
    changeLog: [1, 2, 3, 4, 5].map((batch) => ({ batch, changes: JSON.stringify([large]) })),
  });

  await writeCurrentVersion(storeDirectory, harbourVesselConsumer, 'v1');

  const loadedRow = z.object({ changes: z.string().default(''), size: z.number().optional() });
  let loadedBytes = 0;
  let measuredEntries = 0;

  const store: StoreReader = {
    ...reader,
    withConsumers: (consumers, work, options) =>
      reader.withConsumers(
        consumers,
        (db, call) =>
          work(
            db.withPlugin({
              transformQuery: (args) => args.node,
              transformResult: (args) => {
                for (const row of args.result.rows) {
                  const loaded = loadedRow.parse(row);

                  loadedBytes += loaded.changes.length;
                  measuredEntries += loaded.size === undefined ? 0 : 1;
                }

                return Promise.resolve(args.result);
              },
            }),
            call,
          ),
        options,
      ),
  };

  const read = await readFeedPage(store, {
    consumer: harbourVesselConsumer,
    version: 'v1',
    start: { kind: 'start' },
  });

  const served = read.ok && read.value.kind === 'open' ? read.value.entries : [];

  expect(served.map((entry) => entry.batch)).toStrictEqual([1, 2]);
  expect(loadedBytes).toBeLessThanOrEqual(FEED_PAGE_BYTES);
  expect(measuredEntries).toBe(3);
});
