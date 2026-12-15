import { createHash } from 'node:crypto';
import { ToolInputError } from '@pepys/kit';
import { z } from 'zod';

const cursorSchema = z.tuple([z.string(), z.json()]);

export function createCursor(scope: unknown, cursor?: string) {
  const fingerprint = createHash('sha256').update(JSON.stringify(scope)).digest('base64url');

  const encode = (key: unknown) =>
    Buffer.from(JSON.stringify([fingerprint, key])).toString('base64url');

  if (cursor === undefined) {
    return { encode, after: undefined };
  }

  try {
    const [binding, after] = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );

    if (binding === fingerprint) {
      return { encode, after };
    }
  } catch {
    throw new ToolInputError('Invalid cursor. Repeat the first call without a cursor.');
  }

  throw new ToolInputError(
    'The selection or data changed. Repeat the first call without a cursor.',
  );
}
