import type { Database } from '@tursodatabase/database';
import { z } from 'zod';
import type { IndexedKind } from './collect-indexed-kinds.ts';
import { removeRecords } from './remove-records.ts';

const heldRecords = z.array(z.object({ id: z.string(), kind: z.string(), field: z.string() }));

// A kind that a client can no longer search, or whose text now comes from another field, leaves the
// index with its text.
export async function removeUnindexedRecords(
  db: Database,
  kinds: readonly IndexedKind[],
): Promise<void> {
  const statement = await db.prepare('select id, kind, field from item');
  const rows: unknown = await statement.all();

  const fields = new Map(kinds.map((kind) => [kind.kind, kind.field]));

  const others = heldRecords.parse(rows).filter((row) => fields.get(row.kind) !== row.field);

  await removeRecords(
    db,
    others.map((row) => row.id),
  );
}
