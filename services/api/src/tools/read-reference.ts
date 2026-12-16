import { ToolInputError, entityIDSchema, isEntityID } from '@pepys/kit';
import type { EntityID } from '@pepys/kit';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Exploration } from './types.ts';

export async function readReference(scope: Exploration, text: string): Promise<EntityID> {
  const miss = new ToolInputError('No match. Search for a title or supply a visible entity ID.');

  if (isEntityID(text)) {
    if (!scope.visible.has(text.split(':', 2).join(':'))) {
      throw miss;
    }

    return text;
  }

  const matches = new Set<EntityID>();

  const alias = text.trim().toLowerCase().replace(/\/$/u, '');
  let skipped = false;

  for (const [kind, owner] of scope.context.entityKinds) {
    const name = `${owner.view.table}_alias`;

    if (!scope.visible.has(kind) || !Object.hasOwn(owner.consumer.tables, name)) {
      continue;
    }

    if (scope.attachment.skipped.includes(owner.consumer.name)) {
      skipped = true;
      continue;
    }

    const result = await sql`select entity_id from ${sql.table(name)} where alias=${alias}`.execute(
      scope.db,
    );

    for (const row of result.rows) {
      const id = z.object({ entity_id: entityIDSchema }).parse(row).entity_id;

      if (id.startsWith(`${kind}:`)) {
        matches.add(id);
      }
    }
  }

  const [match] = matches;

  if (skipped || matches.size > 1) {
    const candidates: string[] = [];

    for (const candidate of matches) {
      if (candidates.length === 10 || candidates.join(', ').length + candidate.length > 800) {
        break;
      }

      candidates.push(candidate);
    }

    throw new ToolInputError(
      `${skipped ? 'Alias data is incomplete.' : 'Ambiguous alias.'} Supply an explicit ID. Visible matches: ${candidates.join(', ')}. ${matches.size - candidates.length} omitted. Search for the alias to list matches.`,
    );
  }

  if (!match) {
    throw miss;
  }

  return match;
}
