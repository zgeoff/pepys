import { sql } from 'kysely';
import type { QueryExecutorProvider } from 'kysely';
import { z } from 'zod';

const generationRow = z.object({ user_version: z.number().int().nonnegative() });

// Replaying a deleted database can group facts into different batches. Keep
// the original URL until the first rebuild, then close each earlier stream.
export async function readFeedVersion(
  db: QueryExecutorProvider,
  consumer: string,
  version: string | undefined,
): Promise<string | null> {
  if (version === undefined) {
    return null;
  }

  const result = await sql`pragma ${sql.id(consumer)}.user_version`.execute(db);

  const generation = generationRow.parse(result.rows[0]).user_version;

  return generation === 0 ? version : `${version}.${generation}`;
}
