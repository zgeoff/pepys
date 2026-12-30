import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { Encoder } from '../encoder/encoder.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import { startSearchIndex } from '../search-index/start-search-index.ts';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { createFakeEncoder } from '../test-utils/create-fake-encoder.ts';
import { buildQuayDeployment } from '../test-utils/quay/build-quay-deployment.ts';
import { seedQuayNotices } from '../test-utils/quay/seed-quay-notices.ts';
import type { SeededNotice } from '../test-utils/quay/seed-quay-notices.ts';
import { buildExplorationTools } from './build-exploration-tools.ts';
import { runTool } from './run-tool.ts';

interface FindInput {
  query: string;
  limit?: number;
  from?: string;
  until?: string;
  cursor?: string | undefined;
}

async function setupTest() {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-read-search-'));

  const store = createStoreReader({ storeDirectory });
  const deployment = buildQuayDeployment();
  const context = buildQueryContext(store, deployment);
  const clock = createFakeClock();

  const encoder = createFakeEncoder([
    ['boat', 'ship', 'vessel'],
    ['lamp', 'lantern', 'light'],
  ]);

  onTestFinished(async () => {
    await store.close();

    await rm(storeDirectory, { recursive: true, force: true });
  });

  return {
    context,
    encoder,
    pinNotices: (notices: readonly SeededNotice[]) => seedQuayNotices({ storeDirectory, notices }),

    // turns search by meaning on, and resolves once the first pass ended
    startIndex: async (searchEncoder: Encoder = encoder) => {
      const started = await startSearchIndex({
        store,
        deployment,
        encoder: searchEncoder,
        storeDirectory,
        clock,
        logError: () => {},
      });

      invariant(started.ok, 'a new index opens');
      onTestFinished(() => started.value.stop());

      context.search = started.value;

      await waitFor(() => {
        expect(clock.countPending()).toBe(1);
      });
    },
    readNotices: async (input: FindInput) => {
      const match = z.enum(['text', 'similar']);
      const item = z.object({ title: z.string(), match });

      const page = z.object({
        items: z.array(item),
        total: z.number(),
        nextCursor: z.string().optional(),
      });

      const [tool] = buildExplorationTools(context);

      invariant(tool, 'the search tool comes first');

      const answer = await runTool(context, tool, { limit: 10, ...input }, true);

      return page.parse(answer);
    },
  };
}

test('it lists only literal matches without search by meaning', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Mend the lamp' },
    { number: 2, title: 'Paint the boat' },
  ]);

  const answer = await ctx.readNotices({ query: 'lamp' });

  expect(answer).toStrictEqual({ items: [{ title: 'Mend the lamp', match: 'text' }], total: 1 });
});

test('it lists a record that means the same after the literal matches', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Paint the ship' },
    { number: 2, title: 'Mend the lantern' },
  ]);

  await ctx.startIndex();

  const answer = await ctx.readNotices({ query: 'vessel' });

  expect(answer).toStrictEqual({
    items: [
      { title: 'Paint the ship', match: 'similar' },
      { title: 'Mend the lantern', match: 'similar' },
    ],
    total: 2,
  });
});

test('it puts the record of a full merge commit first', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Mend the lamp', code: '5f0c9a1b7d3e42686a0f1c2b9d8e7a6f5c4b3a29' },
    { number: 2, title: 'Paint the boat', updatedAt: '2026-11-05T08:00:00Z' },
  ]);

  await ctx.startIndex();

  const answer = await ctx.readNotices({ query: '5f0c9a1b7d3e42686a0f1c2b9d8e7a6f5c4b3a29' });

  expect(answer.items[0]).toStrictEqual({ title: 'Mend the lamp', match: 'text' });
});

test('it puts a short commit before a newer title that quotes it', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Mend the lamp', code: '5f0c9a1b7d3e42686a0f1c2b9d8e7a6f5c4b3a29' },
    { number: 2, title: 'Undo 5f0c9a1', updatedAt: '2026-11-05T08:00:00Z' },
  ]);

  const answer = await ctx.readNotices({ query: '5f0c9a1' });

  expect(answer.items).toStrictEqual([
    { title: 'Mend the lamp', match: 'text' },
    { title: 'Undo 5f0c9a1', match: 'text' },
  ]);
});

test.each([['9e8d7c6'], ['acme/quay#999']])(
  'it finds nothing for the unknown %p',
  async (query) => {
    const ctx = await setupTest();

    await ctx.pinNotices([
      { number: 1, title: 'Mend the lamp', code: '5f0c9a1b7d3e42686a0f1c2b9d8e7a6f5c4b3a29' },
    ]);

    await ctx.startIndex();

    const answer = await ctx.readNotices({ query });

    expect(answer).toStrictEqual({ items: [], total: 0 });
  },
);

test('it keeps the order of the literal matches', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Lamp', updatedAt: '2026-11-01T08:00:00Z' },
    { number: 2, title: 'Mend the lamp', updatedAt: '2026-11-02T08:00:00Z' },
    { number: 3, title: 'Clean the lamp glass', updatedAt: '2026-11-03T08:00:00Z' },
  ]);

  await ctx.startIndex();

  const answer = await ctx.readNotices({ query: 'lamp' });

  expect(answer.items).toStrictEqual([
    { title: 'Lamp', match: 'text' },
    { title: 'Clean the lamp glass', match: 'text' },
    { title: 'Mend the lamp', match: 'text' },
  ]);
});

test('it pages from the literal matches into the similar records within the filters', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([
    { number: 1, title: 'Mend the lamp' },
    { number: 2, title: 'Trim the lantern' },
    { number: 3, title: 'Light the quay' },
    { number: 4, title: 'Old lamp', updatedAt: '2026-10-01T08:00:00Z' },
  ]);

  await ctx.startIndex();

  const filters = { query: 'lamp', limit: 2, from: '2026-11-01T00:00:00Z' };

  const first = await ctx.readNotices(filters);
  const second = await ctx.readNotices({ ...filters, cursor: first.nextCursor });

  expect({
    total: first.total,
    titles: [...first.items, ...second.items].map((item) => `${item.match} ${item.title}`),
    nextCursor: second.nextCursor,
  }).toStrictEqual({
    total: 3,
    titles: [
      'text Mend the lamp',
      expect.stringMatching(/^similar (?:Trim the lantern|Light the quay)$/u),
      expect.stringMatching(/^similar (?:Trim the lantern|Light the quay)$/u),
    ],
    nextCursor: undefined,
  });
});

test.each([['"lamp" AND (-boat*)'], ['title:lamp^2 ~ \\'], ['?!,;']])(
  'it answers a query of punctuation %p',
  async (query) => {
    const ctx = await setupTest();

    await ctx.pinNotices([{ number: 1, title: 'Mend the lamp' }]);
    await ctx.startIndex();

    const answer = await ctx.readNotices({ query });

    expect(answer.total).toBeNumber();
  },
);

test('it fails the search when the encoder fails', async () => {
  const ctx = await setupTest();

  await ctx.pinNotices([{ number: 1, title: 'Mend the lamp' }]);

  await ctx.startIndex({
    ...ctx.encoder,
    encodeQuery: () => Promise.reject(new Error('the model ran out of memory')),
  });

  const search = ctx.readNotices({ query: 'lamp' });

  await expect(search).rejects.toThrow('the model ran out of memory');
});
