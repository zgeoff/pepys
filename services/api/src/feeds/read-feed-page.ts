import type { ConsumerDeclaration, Result, StoreReader, StoreReaderFailure } from '@pepys/kit';
import { sql } from 'kysely';
import type { QueryExecutorProvider, RawBuilder } from 'kysely';
import { z } from 'zod';
import { FEED_PAGE_BYTES, FEED_PAGE_ENTRIES } from './constants.ts';
import { readFeedVersion } from './read-feed-version.ts';
import type { FeedPage, FeedStart } from './types.ts';

const tailRow = z.object({ tail: z.number() });
const tailRowsSchema = z.object({ rows: z.array(tailRow).max(1) });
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
    const name = request.consumer.name;

    const version = await readFeedVersion(db, name, call.attached[name]?.version);

    if (version !== request.version) {
      return { kind: 'closed' };
    }

    const tailResult = await sql`
      select batch as tail from ${table} order by batch desc limit 1
    `.execute(db);

    const tailRows = tailRowsSchema.parse(tailResult).rows;
    const tail = tailRows[0]?.tail ?? 0;
    const from = pickFrom(request.start, tail);

    if (from >= tail) {
      return { kind: 'open', from, tail, entries: [] };
    }

    const lastBatch = await readLastBatch(db, table, from);

    const result = await sql`
      select batch, changes from ${table}
      where batch > ${from} and batch <= ${lastBatch} order by batch
    `.execute(db);

    return { kind: 'open', from, tail, entries: entryRowsSchema.parse(result).rows };
  });
}

function pickFrom(start: FeedStart, tail: number): number {
  if (start.kind === 'at') {
    return start.batch;
  }

  return start.kind === 'now' ? tail : 0;
}

const sizeRow = z.object({ batch: z.number(), size: z.number() });
const sizeRowsSchema = z.object({ rows: z.array(sizeRow) });

// The last entry of the page that starts after `from`: whole entries up to the limits, and always at
// least one. Each entry is measured on its own, because the store reads a whole entry to measure it,
// and a query over many would read entries that the page leaves out.
async function readLastBatch(
  db: QueryExecutorProvider,
  table: RawBuilder<unknown>,
  from: number,
): Promise<number> {
  let last = from;
  let bytes = 0;

  for (let count = 0; count < FEED_PAGE_ENTRIES; count += 1) {
    const result = await sql`
      select batch, length(changes) as size from ${table}
      where batch > ${last} order by batch limit 1
    `.execute(db);

    const [next] = sizeRowsSchema.parse(result).rows;

    if (next === undefined || (count > 0 && bytes + next.size > FEED_PAGE_BYTES)) {
      break;
    }

    last = next.batch;
    bytes += next.size;
  }

  return last;
}
