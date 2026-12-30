import type { Database } from '@tursodatabase/database';

export async function runTransaction(db: Database, work: () => Promise<void>): Promise<void> {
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
