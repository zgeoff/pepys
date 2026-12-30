import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from '@tursodatabase/database';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import type { Encoder } from '../encoder/encoder.ts';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { createFakeEncoder } from '../test-utils/create-fake-encoder.ts';
import { buildQuayDeployment } from '../test-utils/quay/build-quay-deployment.ts';
import { seedQuayNotices } from '../test-utils/quay/seed-quay-notices.ts';
import { startSearchIndex } from './start-search-index.ts';

async function setupTest() {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-search-'));

  const store = createStoreReader({ storeDirectory });
  const clock = createFakeClock();
  const logged: string[] = [];

  onTestFinished(async () => {
    await store.close();

    await rm(storeDirectory, { recursive: true, force: true });
  });

  return {
    storeDirectory,
    clock,
    logged,

    // resolves once the first pass ended and the loop waits for the next
    start: async (encoder: Encoder, deployment = buildQuayDeployment()) => {
      const started = await startSearchIndex({
        store,
        deployment,
        encoder,
        storeDirectory,
        clock,
        logError: (message) => {
          logged.push(message);
        },
      });

      if (started.ok) {
        onTestFinished(() => started.value.stop());

        await waitFor(() => {
          expect(clock.countPending()).toBe(1);
        });
      }

      return started;
    },
  };
}

test('it passes again 30 seconds after the last pass ended', async () => {
  const ctx = await setupTest();

  const encoder = createFakeEncoder([]);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  await ctx.start(encoder);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Trim the wick', updatedAt: '2026-11-02T08:00:00Z' }],
  });

  ctx.clock.advance(30_000);

  await waitFor(() => {
    expect(encoder.records).toStrictEqual(['Mend the lamp', 'Trim the wick']);
  });
});

test('it logs a failed pass and runs the next one on time', async () => {
  const ctx = await setupTest();

  const encoder = createFakeEncoder([]);
  const attempts: string[] = [];

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  await ctx.start({
    ...encoder,
    encodeRecord: (title) => {
      attempts.push(title);

      return Promise.reject(new Error('the model ran out of memory'));
    },
  });

  ctx.clock.advance(30_000);

  await waitFor(() => {
    expect({ attempts, logged: ctx.logged }).toStrictEqual({
      attempts: ['Mend the lamp', 'Mend the lamp'],
      logged: ['the search index pass failed', 'the search index pass failed'],
    });
  });
});

test('it drops the text of a field that a client can no longer read before it returns', async () => {
  const ctx = await setupTest();

  const encoder = createFakeEncoder([]);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp', body: 'The wick is short.' }],
  });

  const started = await ctx.start(encoder);

  invariant(started.ok, 'a new index opens');

  await started.value.stop();

  const hidden = await ctx.start(encoder, buildQuayDeployment([]));

  invariant(hidden.ok, 'the index opens again');

  const found = await hidden.value.read('wick', () => true);

  expect(found).toStrictEqual([]);
});

test.each([
  ['lacks the vector table', 'drop table vector'],
  ['lacks a column', 'alter table item drop column field'],
])('it builds the index again over a file that %s', async (_fault, damage) => {
  const ctx = await setupTest();

  const encoder = createFakeEncoder([]);

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const started = await ctx.start(encoder);

  invariant(started.ok, 'a new index opens');

  await started.value.stop();

  const db = await connect(join(ctx.storeDirectory, 'search.db'), {
    experimental: ['index_method'],
  });

  await db.exec(damage);
  await db.close();

  const restarted = await ctx.start(encoder);

  invariant(restarted.ok, 'a damaged index is built again');

  const found = await restarted.value.read('lamp', () => true);

  expect(found).toStrictEqual(['quay:notice:1']);
});

test('it builds the index again for another encoder', async () => {
  const ctx = await setupTest();

  const first = createFakeEncoder([], 'first-model');
  const second = createFakeEncoder([], 'second-model');

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const started = await ctx.start(first);

  invariant(started.ok, 'a new index opens');

  await started.value.stop();
  await ctx.start(second);

  expect(second.records).toStrictEqual(['Mend the lamp']);
});

test('it builds the index again over a file that is no database', async () => {
  const ctx = await setupTest();

  const encoder = createFakeEncoder([]);

  await writeFile(join(ctx.storeDirectory, 'search.db'), 'a page torn in half'.repeat(500));

  await seedQuayNotices({
    storeDirectory: ctx.storeDirectory,
    notices: [{ number: 1, title: 'Mend the lamp' }],
  });

  const started = await ctx.start(encoder);

  expect({ isStarted: started.ok, records: encoder.records }).toStrictEqual({
    isStarted: true,
    records: ['Mend the lamp'],
  });
});

test('it refuses an index file that it has no permission to open, and names the file', async () => {
  const ctx = await setupTest();

  const path = join(ctx.storeDirectory, 'search.db');

  await writeFile(path, '');
  await chmod(path, 0o000);

  const started = await ctx.start(createFakeEncoder([]));

  expect(started).toStrictEqual({ ok: false, failure: expect.stringContaining(path) });
});
