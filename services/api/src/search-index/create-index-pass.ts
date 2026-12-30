import { entityIDSchema } from '@pepys/kit';
import type { EntityID, Presentation, StoreReader } from '@pepys/kit';
import type { Database } from '@tursodatabase/database';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { Encoder } from '../encoder/encoder.ts';
import { buildEntityRow } from '../queries/get-entity/build-entity-row.ts';
import { toSortTime } from '../utils/to-sort-time.ts';
import type { IndexedKind } from './collect-indexed-kinds.ts';
import { pickIndexChanges, pickRecordWrites } from './pick-index-changes.ts';
import type { IndexRecord } from './pick-index-changes.ts';
import { removeHTMLComments } from './remove-html-comments.ts';
import { toVectorBlob } from './to-vector-blob.ts';

export interface IndexPassDependencies {
  store: StoreReader;
  encoder: Encoder;

  // the connection that only the pass writes through
  db: Database;
  kinds: readonly IndexedKind[];
}

// Makes the function that brings the index up to the store. It remembers which consumer version it
// has read every record of, so it reads them all again after a start and after a new version.
export function createIndexPass(dependencies: IndexPassDependencies) {
  const readVersions = new Map<string, string>();

  return async (signal: AbortSignal): Promise<void> => {
    await removeOtherKinds(dependencies.db, dependencies.kinds);

    for (const kind of dependencies.kinds) {
      const listed = await readListed(dependencies.store, kind);

      // a consumer with no current version keeps what the index holds of it
      if (listed === null) {
        continue;
      }

      const held = await readHeldTimes(dependencies.db, kind.kind);

      const changes = pickIndexChanges({
        listed: listed.records,
        held,
        isFull: readVersions.get(kind.kind) !== listed.version,
      });

      const isComplete = await writeBatches(dependencies, kind, changes.toRead, signal);

      if (!isComplete) {
        continue;
      }

      await removeRecords(dependencies.db, changes.toRemove);

      readVersions.set(kind.kind, listed.version);
    }
  };
}

// A kind that the deployment no longer lets a client search leaves the index, its text with it.
async function removeOtherKinds(db: Database, kinds: readonly IndexedKind[]): Promise<void> {
  const statement = await db.prepare('select id, kind from item');
  const rows: unknown = await statement.all();

  const indexed = new Set(kinds.map((kind) => kind.kind));

  const heldKind = z.object({ id: z.string(), kind: z.string() });
  const heldKinds = z.array(heldKind).parse(rows);
  const others = heldKinds.filter((row) => !indexed.has(row.kind));

  await removeRecords(
    db,
    others.map((row) => row.id),
  );
}

async function removeRecords(db: Database, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }

  await runTransaction(db, async () => {
    for (const id of ids) {
      await db.run('delete from vector where id = ?', id);
      await db.run('delete from item where id = ?', id);
    }
  });
}

async function runTransaction(db: Database, work: () => Promise<void>): Promise<void> {
  await db.exec('begin');

  try {
    await work();

    await db.exec('commit');
  } finally {
    if (db.inTransaction) {
      await db.exec('rollback');
    }
  }
}

const listedRows = z.array(z.object({ id: entityIDSchema, updated_at: z.string() }));

async function readListed(
  store: StoreReader,
  kind: IndexedKind,
): Promise<{ version: string; records: Map<EntityID, string> } | null> {
  const result = await store.withConsumers(
    [],
    async (db, attachment) => {
      const version = attachment.attached[kind.consumer.name]?.version;

      if (version === undefined) {
        return null;
      }

      const rows = await db
        .selectFrom('entity')
        .select(['id', 'updated_at'])
        .where('kind', '=', kind.kind)
        .where(sql`typeof(title)`, '=', 'text')
        .where(sql`typeof(updated_at)`, '=', 'text')
        .execute();

      return {
        version,
        records: new Map(
          listedRows.parse(rows).map((row) => [row.id, toSortTime(row.updated_at)] as const),
        ),
      };
    },
    { whenCurrent: [kind.consumer] },
  );

  invariant(result.ok, 'a call that requires no consumer never fails');

  return result.value;
}

const heldTimes = z.array(z.object({ id: z.string(), updated_at: z.string() }));

async function readHeldTimes(db: Database, kind: string): Promise<Map<string, string>> {
  const statement = await db.prepare('select id, updated_at from item where kind = ?');
  const rows: unknown = await statement.all(kind);

  return new Map(heldTimes.parse(rows).map((row) => [row.id, row.updated_at]));
}

// The records a pass reads, embeds and commits at a time: the stored payloads of every record don't
// fit in the API's memory together.
const batchSize = 50;

// Returns false when the pass stopped before the last batch.
async function writeBatches(
  dependencies: IndexPassDependencies,
  kind: IndexedKind,
  ids: readonly string[],
  signal: AbortSignal,
): Promise<boolean> {
  for (let start = 0; start < ids.length; start += batchSize) {
    if (signal.aborted) {
      return false;
    }

    // the store call ends here, so no lock on a consumer file outlives a batch's embedding
    const records = await readRecords(
      dependencies.store,
      kind,
      ids.slice(start, start + batchSize),
    );

    if (records === null) {
      return false;
    }

    await writeRecords(dependencies, kind.kind, records);
  }

  return true;
}

const rowRecords = z.array(z.record(z.string(), z.unknown()));

async function readRecords(
  store: StoreReader,
  kind: IndexedKind,
  ids: readonly string[],
): Promise<IndexRecord[] | null> {
  const result = await store.withConsumers(
    [],
    async (db, attachment) => {
      if (attachment.attached[kind.consumer.name] === undefined) {
        return null;
      }

      const batch = z.array(entityIDSchema).parse(ids);

      const entities = await db
        .selectFrom('entity')
        .select(['id', 'title', 'updated_at'])
        .where('kind', '=', kind.kind)
        .where('id', 'in', batch)
        .where(sql`typeof(title)`, '=', 'text')
        .where(sql`typeof(updated_at)`, '=', 'text')
        .execute();

      const view = kind.view;
      const rowsOfBatch = sql.join(batch);

      const stored =
        await sql`select * from ${sql.table(view.table)} where ${sql.ref(view.id)} in (${rowsOfBatch})`.execute(
          db,
        );

      const declaration = kind.consumer.tables[view.table];
      const presentation = kind.presentation;

      invariant(declaration, 'the deployment check accepts no view of an unknown table');
      invariant(isRowPresentation(presentation), 'a presentation reads a row');

      const readBody = (row: Record<string, unknown>) => {
        const entityRow = buildEntityRow(declaration, row);

        return presentation.fields[kind.field]?.read(entityRow) ?? '';
      };

      const storedRows = rowRecords.parse(stored.rows);

      const bodies = new Map(storedRows.map((row) => [row[view.id], readBody(row)]));

      return entities.map((entity) => ({
        id: entity.id,
        title: entity.title,
        updatedAt: toSortTime(entity.updated_at),
        body: removeHTMLComments(bodies.get(entity.id) ?? ''),
      }));
    },
    { whenCurrent: [kind.consumer] },
  );

  invariant(result.ok, 'a call that requires no consumer never fails');

  return result.value;
}

function isRowPresentation(
  presentation: Presentation,
): presentation is Presentation<Record<string, unknown>> {
  return typeof presentation.summary === 'function';
}

async function writeRecords(
  dependencies: IndexPassDependencies,
  kind: string,
  records: readonly IndexRecord[],
): Promise<void> {
  const db = dependencies.db;
  const encoder = dependencies.encoder;

  const heldRecords = await readHeldTexts(db, records);

  const writes = pickRecordWrites(records, heldRecords);
  const embedded: { record: IndexRecord; vector: Float32Array }[] = [];

  for (const record of writes.toEmbed) {
    const vector = await encoder.encodeRecord(record.title, record.body);

    embedded.push({ record, vector });
  }

  await runTransaction(db, async () => {
    for (const entry of embedded) {
      const record = entry.record;

      await db.run(
        `insert into item (id, kind, updated_at, title, body) values (?, ?, ?, ?, ?)
          on conflict (id) do update set kind = excluded.kind, updated_at = excluded.updated_at,
          title = excluded.title, body = excluded.body`,
        record.id,
        kind,
        record.updatedAt,
        record.title,
        record.body,
      );

      await db.run(
        `insert into vector (id, vector) values (?, ?)
          on conflict (id) do update set vector = excluded.vector`,
        record.id,
        toVectorBlob(entry.vector),
      );
    }

    for (const record of writes.toTouch) {
      await db.run('update item set updated_at = ? where id = ?', record.updatedAt, record.id);
    }
  });
}

const heldTexts = z.array(z.object({ id: z.string(), title: z.string(), body: z.string() }));

async function readHeldTexts(db: Database, records: readonly IndexRecord[]) {
  if (records.length === 0) {
    return new Map<string, { title: string; body: string }>();
  }

  const statement = await db.prepare(
    `select id, title, body from item where id in (${records.map(() => '?').join(', ')})`,
  );

  const rows: unknown = await statement.all(...records.map((record) => record.id));

  return new Map(heldTexts.parse(rows).map((row) => [row.id, row]));
}
