import { entityIDSchema } from '@pepys/kit';
import { sql } from 'kysely';
import { z } from 'zod';
import { compareText } from '../queries/neighbourhood/compare-text.ts';
import type { Exploration } from './types.ts';

interface Search {
  query: string;
  source?: string | undefined;
  kind?: string | undefined;
  from?: string | undefined;
  until?: string | undefined;
  limit: number;
}

const searchRows = z.array(
  z.object({
    id: entityIDSchema,
    kind: z.string(),
    title: z.string(),
    updated_at: z.string(),
    term: z.string(),
  }),
);

interface SearchResult {
  item: { id: string; kind: string; title: string };
  key: [number, string, string];
}

export async function readSearch(
  scope: Exploration,
  input: Search,
  after?: [number, string, string],
) {
  const query = input.query.toLowerCase().replaceAll('ς', 'σ');

  const kinds = [...scope.visible].filter(
    (kind) =>
      (input.kind === undefined || input.kind === kind) &&
      (input.source === undefined || kind.startsWith(`${input.source}:`)),
  );

  const skippedSources = [
    ...new Set(
      kinds
        .filter((kind) =>
          scope.attachment.skipped.includes(
            scope.context.entityKinds.get(kind)?.consumer.name ?? '',
          ),
        )
        .map((kind) => kind.split(':')[0]),
    ),
  ];

  const output = skippedSources?.length ? { skippedSources } : {};

  if (kinds.length === 0) {
    return { output, total: 0, rows: [] };
  }

  const terms = [
    sql`select id, lower(title) as term from entity where kind in (${sql.join(kinds)})`,
  ];

  for (const kind of kinds) {
    const owner = scope.context.entityKinds.get(kind);

    if (!owner || scope.attachment.skipped.includes(owner.consumer.name)) {
      continue;
    }

    const view = owner.view;
    const consumer = owner.consumer;
    const aliases = `${view.table}_alias`;

    if (Object.hasOwn(consumer.tables, aliases)) {
      terms.push(sql`select entity_id as id, alias as term from ${sql.table(aliases)}`);
    }

    const presentation = scope.context.deployment.presentations.find(
      (entry) => entry.kind === kind,
    );

    for (const column of presentation?.search ?? []) {
      terms.push(
        sql`select ${sql.ref(view.id)} as id,lower(cast(${sql.ref(column)} as text)) as term from ${sql.table(view.table)}`,
      );
    }
  }

  const selection = sql`(with terms as (${sql.join(terms, sql` union all `)})
 select entity.id,kind,title,updated_at,term from entity join terms on entity.id=terms.id
 where kind in (${sql.join(kinds)}) and (instr(term,${query})>0 or length(term)<>length(cast(term as blob))))`.as(
    'selected',
  );

  const found = await scope.db.selectFrom(selection).selectAll().execute();

  const matches = new Map<string, SearchResult>();

  for (const row of searchRows.parse(found)) {
    const term = row.term.toLowerCase().replaceAll('ς', 'σ');
    const time = toSortTime(row.updated_at);

    if (
      !term.includes(query) ||
      (input.from !== undefined && time < toSortTime(input.from)) ||
      (input.until !== undefined && time >= toSortTime(input.until))
    ) {
      continue;
    }

    if (!matches.has(row.id) || term === query) {
      matches.set(row.id, {
        item: { id: row.id, kind: row.kind, title: row.title },
        key: [term === query ? 0 : 1, time, row.id],
      });
    }
  }

  const rows = [...matches.values()]
    .filter((entry) => !after || compareKeys(entry.key, after) > 0)
    .toSorted((left, right) => compareKeys(left.key, right.key))
    .slice(0, input.limit + 1);

  return { output, total: matches.size, rows };
}

function toSortTime(value: string) {
  return value
    .replace(/Z$/u, '')
    .replace(/(?<fraction>\.\d*?)0+$/u, '$<fraction>')
    .replace(/\.$/u, '');
}

function compareKeys(left: SearchResult['key'], right: SearchResult['key']) {
  return left[0] - right[0] || compareText(right[1], left[1]) || compareText(left[2], right[2]);
}
