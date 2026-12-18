import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import { connect } from '@tursodatabase/database';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createApp } from '../../app/create-app.ts';
import { buildQueryContext } from '../../queries/build-query-context.ts';
import { createStoreReader } from '../../store-reader/create-store-reader.ts';
import { seedChangeEntry } from '../feeds/seed-change-entry.ts';
import { harbourPlugin, harbourVesselConsumer } from '../harbour/harbour-plugin.ts';
import { seedConsumerVersion, writeCurrentVersion } from '../seed-consumer-version.ts';

export interface FixtureStream {
  contentType: string;

  // reads the stream through the production route
  read: (request: Request) => Promise<Response>;

  // adds one change log row, as the host does after a commit
  append: (messages: readonly unknown[]) => Promise<number>;
  close: () => Promise<void>;
}

// How much faster than real time the live reads of the fixture check the log, so a conformance run
// does not wait a second for each live event.
const SPEED_UP = 20;

// One stream of the conformance fixture: a store folder with a consumer file whose change log is
// the stream, served by the production app. The stream's one version is always current.
export async function createFixtureStream(contentType: string): Promise<FixtureStream> {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-fixture-'));

  const directory = await seedConsumerVersion({
    storeDirectory,
    consumer: harbourVesselConsumer,
    version: 'v1',
  });

  await writeCurrentVersion(storeDirectory, harbourVesselConsumer, 'v1');

  const checked = checkDeployment(
    defineDeployment({ name: 'harbour', plugins: [harbourPlugin], feeds: ['harbour_vessel'] }),
  );

  invariant(checked.ok, 'the harbour deployment with a feed is valid');

  const store = createStoreReader({ storeDirectory });

  const clock = {
    ...systemClock,
    sleep: (delayMs: number, signal?: AbortSignal) => systemClock.sleep(delayMs / SPEED_UP, signal),
  };

  const stopped = new AbortController();

  const app = createApp(buildQueryContext(store, checked.value), {
    logError: (message, error) => {
      console.error(message, error);
    },
    oauth: null,
    feeds: { clock, stopped: stopped.signal },
  });

  const writer = await connect(join(directory, 'consumer.db'), {
    experimental: ['multiprocess_wal'],
  });

  let lastBatch = 0;

  return {
    contentType,
    read: (request) => app.handle(request),
    append: async (messages) => {
      lastBatch += 1;

      await seedChangeEntry(
        { run: (statement) => writer.exec(statement) },
        { batch: lastBatch, messages },
      );

      return lastBatch;
    },
    close: async () => {
      stopped.abort();

      await writer.close();
      await store.close();

      await rm(storeDirectory, { recursive: true, force: true });
    },
  };
}
