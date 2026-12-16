import type { Kysely } from 'kysely';

// Deletes every vessel through a connection, for a test that a read-only connection refuses it.
export async function seedVesselDeletion(
  db: Kysely<{ harbour_vessel: { id: string } }>,
): Promise<void> {
  await db.deleteFrom('harbour_vessel').execute();
}
