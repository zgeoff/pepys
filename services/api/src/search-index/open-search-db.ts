import { mkdir, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Result } from '@pepys/kit';
import { connect } from '@tursodatabase/database';
import type { Database } from '@tursodatabase/database';
import { z } from 'zod';

export interface SearchDatabase {
  // the connection that the index pass writes through
  write: Database;

  // a second one, so a search never waits inside the pass's transaction
  read: Database;
}

// Opens the index file, and builds it again when it is missing, corrupt or made by another encoder.
export async function openSearchDB(
  path: string,
  encoderID: string,
): Promise<Result<SearchDatabase, string>> {
  try {
    await mkdir(dirname(path), { recursive: true });

    const isCurrent = await readIndexMatches(path, encoderID);

    if (!isCurrent) {
      await writeEmptyIndex(path, encoderID);
    }

    const write = await openFile(path);
    const read = await openFile(path);

    return { ok: true, value: { write, read } };
  } catch (error) {
    return { ok: false, failure: `the search index at ${path} can't be opened: ${String(error)}` };
  }
}

// Fails on a file that lacks a table or a column that the API reads.
const indexReads = [
  'select id, kind, field, updated_at, title, body from item limit 0',
  'select id, vector from vector limit 0',
];

const meta = z.object({ encoder_id: z.string() });

// A lock or a permission is a fault of the host, which a new file would not cure.
const hostFault = /locking error|permission denied|read-only file system|no space left/iu;

// Whether the file is an index that this encoder made. Throws on a fault of the host.
async function readIndexMatches(path: string, encoderID: string): Promise<boolean> {
  const isPresent = await Bun.file(path).exists();

  if (!isPresent) {
    return false;
  }

  try {
    const db = await openFile(path);

    try {
      for (const indexRead of indexReads) {
        const probe = await db.prepare(indexRead);

        await probe.all();
      }

      const statement = await db.prepare('select encoder_id from meta');
      const row: unknown = await statement.get();

      return meta.safeParse(row).data?.encoder_id === encoderID;
    } finally {
      await db.close();
    }
  } catch (error) {
    if (hostFault.test(String(error))) {
      throw error;
    }

    return false;
  }
}

function openFile(path: string): Promise<Database> {
  return connect(path, { experimental: ['index_method'] });
}

const schema = `
begin;
create table item (
  id text not null primary key,
  kind text not null,
  field text not null,
  updated_at text not null,
  title text not null,
  body text not null
);
create index item_text on item using fts (title, body);
create table vector (id text not null primary key, vector blob not null);
create table meta (encoder_id text not null);
commit;
`;

async function writeEmptyIndex(path: string, encoderID: string): Promise<void> {
  await Promise.all(
    ['', '-wal', '-shm', '-tshm'].map((suffix) => rm(`${path}${suffix}`, { force: true })),
  );

  const db = await openFile(path);

  try {
    await db.exec(schema);
    await db.run('insert into meta (encoder_id) values (?)', encoderID);
  } finally {
    await db.close();
  }
}
