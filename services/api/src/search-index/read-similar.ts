import type { Database } from '@tursodatabase/database';
import { z } from 'zod';
import type { Encoder } from '../encoder/encoder.ts';
import { isIdentifier } from '../utils/is-identifier.ts';
import { buildWordQuery } from './build-word-query.ts';
import { pickSimilar } from './pick-similar.ts';
import { toVectorBlob } from './to-vector-blob.ts';

interface SimilarQuery {
  db: Database;
  encoder: Encoder;
  query: string;
  isAllowed: (id: string) => boolean;
}

// The first records by words and the first by meaning, merged. Each list takes its first 50 from
// the records that `isAllowed` takes, so a filter never leaves a list short. An identifier gets
// records by words only, so a commit hash that nothing holds finds nothing.
export async function readSimilar(input: SimilarQuery): Promise<string[]> {
  const byWords = await readByWords(input);

  const byMeaning = isIdentifier(input.query) ? [] : await readByMeaning(input);

  return pickSimilar(byWords, byMeaning);
}

async function readByWords(input: SimilarQuery): Promise<string[]> {
  const words = buildWordQuery(input.query);

  if (words === null) {
    return [];
  }

  // Numbered parameters: with a plain `?` twice, Turso scores every row 0.
  const statement = await input.db.prepare(
    'select id from item where fts_match(title, body, ?1) order by fts_score(title, body, ?1) desc',
  );

  const rows: unknown = await statement.all(words);

  return pickAllowed(rows, input.isAllowed);
}

const rankedSize = 50;
const idRows = z.array(z.object({ id: z.string() }));

function pickAllowed(rows: unknown, isAllowed: (id: string) => boolean): string[] {
  return idRows
    .parse(rows)
    .map((row) => row.id)
    .filter((id) => isAllowed(id))
    .slice(0, rankedSize);
}

async function readByMeaning(input: SimilarQuery): Promise<string[]> {
  const vector = await input.encoder.encodeQuery(input.query);

  const statement = await input.db.prepare(
    'select id from vector order by vector_distance_cos(vector, ?1)',
  );

  const rows: unknown = await statement.all(toVectorBlob(vector));

  return pickAllowed(rows, input.isAllowed);
}
