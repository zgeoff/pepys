import { ToolInputError } from '@pepys/kit';
import type { Presentation } from '@pepys/kit';
import { sql } from 'kysely';
import { z } from 'zod';
import { buildEntityRow } from '../queries/get-entity/build-entity-row.ts';
import { createCursor } from './create-cursor.ts';
import { readReference } from './read-reference.ts';
import type { Exploration } from './types.ts';

interface SummaryInput {
  entity: string;
  field?: string | undefined;
  cursor?: string | undefined;
}

export async function readSummary(scope: Exploration, input: SummaryInput) {
  const id = await readReference(scope, input.entity);

  const kind = id.split(':', 2).join(':');
  const context = scope.context;
  const db = scope.db;
  const coverage = scope.coverage;
  const owner = context.entityKinds.get(kind);

  if (owner && scope.attachment.skipped.includes(owner.consumer.name)) {
    throw new ToolInputError('Source unavailable. Retry the lookup later.');
  }

  const entity = await db
    .selectFrom('entity')
    .selectAll()
    .where('id', '=', id)
    .where('kind', '=', kind)
    .executeTakeFirst();

  if (!entity || !owner) {
    throw new ToolInputError('No visible record. Search by title or check the ID.');
  }

  const presentations = context.deployment.presentations;
  const mcp = context.deployment.mcp;
  const presentation = presentations.find((entry) => entry.kind === kind);
  const allowed = mcp.tools.includes('pepys_inspect') ? (mcp.fields[kind] ?? []) : [];

  const fields = Object.entries(presentation?.fields ?? {})
    .filter(([name]) => allowed.includes(name))
    .map(([name, field]) => ({ name, description: field.description }));

  const summary = {
    ...coverage,
    id,
    kind,
    title: entity.title,
    url: entity.url ?? undefined,
    actor:
      entity.actor && scope.visible.has(entity.actor.split(':', 2).join(':'))
        ? entity.actor
        : undefined,
    updatedAt: entity.updated_at,
    fields,
  };

  if (!presentation && input.field === undefined) {
    return summary;
  }

  if (
    !presentation ||
    !isRowPresentation(presentation) ||
    (input.field !== undefined && !allowed.includes(input.field))
  ) {
    throw new ToolInputError('Choose a field listed for this record.');
  }

  const table = owner.view.table;
  const column = owner.view.id;

  const stored =
    await sql`select * from ${sql.table(table)} where ${sql.ref(column)}=${id}`.execute(db);

  const declaration = owner.consumer.tables[table];

  if (!declaration) {
    throw new Error('Missing table declaration.');
  }

  const row = buildEntityRow(declaration, z.record(z.string(), z.unknown()).parse(stored.rows[0]));

  if (input.field === undefined) {
    return { ...summary, details: presentation.summary(row) };
  }

  const text = presentation.fields[input.field]?.read(row);

  if (text === null || text === undefined) {
    throw new ToolInputError('This record has no value for that field.');
  }

  const afterResult = createCursor(
    [id, input.field, scope.attachment.attached, mcp, text],
    input.cursor,
  );

  const after = afterResult.after;
  const encode = afterResult.encode;

  const offset = z
    .number()
    .int()
    .nonnegative()
    .max(text.length)
    .safeParse(after ?? 0);

  if (!offset.success) {
    throw new ToolInputError('Start the field again without a cursor.');
  }

  let end = offset.data;
  let bytes = 0;

  for (const character of text.slice(end)) {
    bytes += Buffer.byteLength(JSON.stringify(character)) - 2;

    if (bytes > 10_000) {
      break;
    }

    end += character.length;
  }

  return {
    source: kind.split(':')[0],
    text: text.slice(offset.data, end),
    remaining: text.slice(end).match(/./gsu)?.length ?? 0,
    nextCursor: end < text.length ? encode(end) : undefined,
  };
}

function isRowPresentation(
  presentation: Presentation,
): presentation is Presentation<Record<string, unknown>> {
  return typeof presentation.summary === 'function';
}
