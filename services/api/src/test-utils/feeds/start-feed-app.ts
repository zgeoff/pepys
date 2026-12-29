import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkDeployment, defineDeployment } from '@pepys/kit';
import type { StoreReader } from '@pepys/kit';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { createApp } from '../../app/create-app.ts';
import { buildQueryContext } from '../../queries/build-query-context.ts';
import { createStoreReader } from '../../store-reader/create-store-reader.ts';
import { harbourPlugin, harbourVesselConsumer } from '../harbour/harbour-plugin.ts';
import { seedConsumerVersion, writeCurrentVersion } from '../seed-consumer-version.ts';
import { startLiveWriter } from '../start-live-writer.ts';
import type { LiveWriter } from '../start-live-writer.ts';
import { seedChangeEntry } from './seed-change-entry.ts';

interface ChangeEntry {
  batch: number;
  messages: readonly unknown[];
}

interface VesselRow {
  id: string;
  name: string;
}

interface VesselVersion {
  version: string;
  generation?: number;

  // the change log, one row per batch, each a list of State Protocol messages
  entries?: readonly ChangeEntry[];
  rows?: readonly VesselRow[];
}

interface FeedApp {
  clock: ReturnType<typeof createFakeClock>;

  // aborts the signal that stops the feeds, as stopping the server does
  stopServer: () => void;

  // what the app logged as an error
  logged: { message: string; error: unknown }[];

  // makes every later read of the store throw
  breakStore: () => void;

  get: (path: string, init?: RequestInit) => Promise<Response>;
  seedVersion: (version: VesselVersion) => Promise<void>;
  makeCurrent: (version: string) => Promise<void>;

  // appends a change log row to a version's file from another process, as the host would
  appendEntry: (version: string, entry: ChangeEntry) => Promise<void>;
}

// The harbour API with a feed on the harbour_vessel consumer, a fake clock, and a store folder in
// which a test seeds the versions of the consumer. `stack` closes everything.
export async function startFeedApp(stack: AsyncDisposableStack): Promise<FeedApp> {
  const storeDirectory = await mkdtemp(join(tmpdir(), 'pepys-feed-'));

  stack.defer(() => rm(storeDirectory, { recursive: true, force: true }));

  const reader = createStoreReader({ storeDirectory });

  stack.defer(() => reader.close());

  let broken = false;

  const store: StoreReader = {
    ...reader,
    withConsumers: (consumers, work, options) => {
      if (broken) {
        throw new Error('store boom');
      }

      return reader.withConsumers(consumers, work, options);
    },
  };

  const logged: FeedApp['logged'] = [];

  const checked = checkDeployment(
    defineDeployment({ name: 'harbour', plugins: [harbourPlugin], feeds: ['harbour_vessel'] }),
  );

  invariant(checked.ok, 'the harbour deployment with a feed is valid');

  const clock = createFakeClock({ startMs: Date.UTC(2026, 11, 1) });

  const stopped = new AbortController();

  const app = createApp(buildQueryContext(store, checked.value), {
    logError: (message, error) => {
      logged.push({ message, error });
    },
    oauth: null,
    feeds: { clock, stopped: stopped.signal },
  });

  const writers = new Map<string, LiveWriter>();

  return {
    clock,
    logged,
    breakStore: () => {
      broken = true;
    },
    stopServer: () => {
      stopped.abort();
    },
    get: (path, init) => app.handle(new Request(`http://localhost${path}`, init)),
    seedVersion: async (options) => {
      await seedConsumerVersion({
        storeDirectory,
        consumer: harbourVesselConsumer,
        version: options.version,
        generation: options.generation,
        rows: { harbour_vessel: (options.rows ?? []).map((row) => toVesselRow(row)) },
        changeLog: (options.entries ?? []).map((entry) => ({
          batch: entry.batch,
          changes: JSON.stringify(entry.messages),
        })),
      });
    },
    makeCurrent: (version) => writeCurrentVersion(storeDirectory, harbourVesselConsumer, version),
    appendEntry: async (version, entry) => {
      let writer = writers.get(version);

      if (writer === undefined) {
        writer = await startLiveWriter(
          join(storeDirectory, 'harbour_vessel', version, 'consumer.db'),
          stack,
        );

        writers.set(version, writer);
      }

      await seedChangeEntry(writer, entry);
    },
  };
}

function toVesselRow(row: VesselRow) {
  return { id: row.id, name: row.name, updated_at: '2026-11-01T08:00:00.000Z' };
}
