import type { Database } from '@tursodatabase/database';
import { runTransaction } from './run-transaction.ts';

export async function removeRecords(db: Database, ids: readonly string[]): Promise<void> {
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
