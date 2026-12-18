import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stream } from '@durable-streams/client';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { createApp } from '../app/create-app.ts';
import { buildQueryContext } from '../queries/build-query-context.ts';
import { createStoreReader } from '../store-reader/create-store-reader.ts';
import { buildVesselInsert } from '../test-utils/feeds/build-vessel-insert.ts';
import { seedChangeEntry } from '../test-utils/feeds/seed-change-entry.ts';
import { harbourPlugin, harbourVesselConsumer } from '../test-utils/harbour/harbour-plugin.ts';
import { seedConsumerVersion, writeCurrentVersion } from '../test-utils/seed-consumer-version.ts';
import { startLiveWriter } from '../test-utils/start-live-writer.ts';

async function setupTest() {
  const stack = new AsyncDisposableStack();

  onTestFinished(() => stack.disposeAsync());

  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-client-'));

  stack.defer(() => rm(storeDirectory, { recursive: true, force: true }));

  const directory = await seedConsumerVersion({
    storeDirectory,
    consumer: harbourVesselConsumer,
    version: 'v1',
    changeLog: [
      { batch: 1, changes: JSON.stringify([buildVesselInsert('harbour:vessel:7', 'Tern')]) },
    ],
  });

  await writeCurrentVersion(storeDirectory, harbourVesselConsumer, 'v1');

  const store = createStoreReader({ storeDirectory });

  stack.defer(() => store.close());

  const checked = checkDeployment(
    defineDeployment({ name: 'harbour', plugins: [harbourPlugin], feeds: ['harbour_vessel'] }),
  );

  invariant(checked.ok, 'the harbour deployment with a feed is valid');

  const stopped = new AbortController();

  const app = createApp(buildQueryContext(store, checked.value), {
    logError: () => {},
    oauth: null,
    feeds: { clock: systemClock, stopped: stopped.signal },
  });

  app.listen({ hostname: '127.0.0.1', port: 0 });

  stack.defer(() => {
    stopped.abort();

    return app.stop();
  });

  const writer = await startLiveWriter(join(directory, 'consumer.db'), stack);

  return {
    url: `http://127.0.0.1:${app.server?.port}/rpc/feeds/harbour_vessel`,
    appendEntry: (batch: number, messages: readonly unknown[]) =>
      seedChangeEntry(writer, { batch, messages }),
    stack,
  };
}

test('it gives the Durable Streams client every message from -1, then each entry the host commits', async () => {
  const ctx = await setupTest();

  const received: unknown[] = [];

  const session = await stream({ url: ctx.url, offset: '-1', live: 'sse', json: true });

  ctx.stack.defer(() => {
    session.cancel();
  });

  session.subscribeJson((batch) => {
    received.push(...batch.items);

    return Promise.resolve();
  });

  await ctx.appendEntry(2, [buildVesselInsert('harbour:vessel:8', 'Petrel')]);

  await waitFor(() => {
    expect(received).toStrictEqual([
      buildVesselInsert('harbour:vessel:7', 'Tern'),
      buildVesselInsert('harbour:vessel:8', 'Petrel'),
    ]);
  });
});
