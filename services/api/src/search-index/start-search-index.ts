import { join } from 'node:path';
import type { CheckedDeployment, Result, StoreReader } from '@pepys/kit';
import type { Clock } from '@zgeoff/std';
import type { Encoder } from '../encoder/encoder.ts';
import { collectIndexedKinds } from './collect-indexed-kinds.ts';
import { createIndexPass } from './create-index-pass.ts';
import { openSearchDB } from './open-search-db.ts';
import { readSimilar } from './read-similar.ts';
import { removeUnindexedRecords } from './remove-unindexed-records.ts';
import type { SimilarSearch } from './types.ts';

interface SearchIndexDependencies {
  store: StoreReader;
  deployment: CheckedDeployment;
  encoder: Encoder;
  storeDirectory: string;
  clock: Clock;
  logError: (message: string, error: unknown) => void;
}

export interface SearchIndex extends SimilarSearch {
  // ends the loop after the batch in flight, then closes the encoder and the file
  readonly stop: () => Promise<void>;
}

const passIntervalMs = 30_000;

// Opens `search.db` in the store folder and keeps it up to the store: one pass at once, and the
// next one 30 seconds after the last one ends. It returns before the first pass ends.
export async function startSearchIndex(
  dependencies: SearchIndexDependencies,
): Promise<Result<SearchIndex, string>> {
  const store = dependencies.store;
  const encoder = dependencies.encoder;
  const path = join(dependencies.storeDirectory, 'search.db');

  const opened = await openSearchDB(path, encoder.id);

  if (!opened.ok) {
    return opened;
  }

  const read = opened.value.read;
  const write = opened.value.write;
  const kinds = collectIndexedKinds(dependencies.deployment);
  const runPass = createIndexPass({ store, encoder, db: write, kinds });

  // before the first search, so none matches text that a client may no longer read
  await removeUnindexedRecords(write, kinds);

  const stopping = new AbortController();

  const runLoop = async (): Promise<void> => {
    while (!stopping.signal.aborted) {
      try {
        await runPass(stopping.signal);
      } catch (error) {
        dependencies.logError('the search index pass failed', error);
      }

      await dependencies.clock.sleep(passIntervalMs, stopping.signal);
    }
  };

  const loop = runLoop();

  return {
    ok: true,
    value: {
      kinds: new Set(kinds.map((kind) => kind.kind)),
      read: (query, isAllowed) => readSimilar({ db: read, encoder, query, isAllowed }),
      stop: async () => {
        stopping.abort();

        await loop;

        await encoder.close();
        await read.close();
        await write.close();
      },
    },
  };
}
