import type { ConsumerDeclaration, Result, StoreReader, StoreReaderFailure } from '@pepys/kit';
import { sql } from 'kysely';
import { z } from 'zod';
import { FEED_PAGE_ENTRIES } from './constants.ts';
import { pickFeedEntries } from './pick-feed-entries.ts';
import type { FeedPage, FeedStart } from './types.ts';

const tailRow = z.object({ tail: z.number() });
const tailRowsSchema = z.object({ rows: z.array(tailRow).length(1) });
const entryRow = z.object({ batch: z.number(), changes: z.string() });
const entryRowsSchema = z.object({ rows: z.array(entryRow) });

interface FeedRead {
  consumer: ConsumerDeclaration;
  version: string;
  start: FeedStart;
}

// One page of a stream in one call on the store, which holds no transaction once it returns. A
// version that is not the consumer's current one reads as closed.
export function readFeedPage(
  store: StoreReader,
  request: FeedRead,
): Promise<Result<FeedPage, StoreReaderFailure>> {
  const table = sql.table(`${request.consumer.name}.change_log`);

  return store.withConsumers([request.consumer], async (db, call): Promise<FeedPage> => {
    if (call.attached[request.consumer.name]?.version !== request.version) {
      return { kind: 'closed' };
    }

    const tailResult = await sql`select coalesce(max(batch), 0) as tail from ${table}`.execute(db);

    const tailRows = tailRowsSchema.parse(tailResult).rows;
    const tail = tailRows[0]?.tail ?? 0;
    const from = pickFrom(request.start, tail);

    if (from >= tail) {
      return { kind: 'open', from, tail, entries: [] };
    }

    const result = await sql`
      select batch, changes from ${table}
      where batch > ${from} order by batch limit ${FEED_PAGE_ENTRIES}
    `.execute(db);

    const rows = entryRowsSchema.parse(result).rows;

    return { kind: 'open', from, tail, entries: pickFeedEntries(rows) };
  });
}

function pickFrom(start: FeedStart, tail: number): number {
  if (start.kind === 'at') {
    return start.batch;
  }

  return start.kind === 'now' ? tail : 0;
}
