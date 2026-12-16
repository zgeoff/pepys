import type { EntityID } from '@pepys/kit';
import { sql } from 'kysely';
import type { Edge, Exploration } from './types.ts';

export async function readEdges(
  scope: Exploration,
  id: EntityID,
  includeHubs: boolean,
  limit?: number,
) {
  const types = [...scope.context.linkRegistry.values()]
    .filter((link) => includeHubs || !link.hub)
    .map((link) => link.name);

  if (types.length === 0 || scope.visible.size === 0) {
    return { edges: [], read: 0, cut: false };
  }

  const visible = [...scope.visible].map(
    (kind) => sql`instr(case when from_id=${id} then to_id else from_id end,${`${kind}:`})=1`,
  );

  let query = scope.db
    .selectFrom('link_effective')
    .select(['from_id', 'to_id', 'type', 'confidence', 'origin'])
    .where('type', 'in', types)
    .where((builder) => builder.or([builder('from_id', '=', id), builder('to_id', '=', id)]))
    .where((builder) => builder(sql`(${sql.join(visible, sql` or `)})`, '=', 1))
    .orderBy('type')
    .orderBy(sql`case when from_id=${id} then to_id else from_id end`)
    .orderBy('from_id')
    .orderBy('to_id')
    .orderBy('confidence', 'desc')
    .orderBy('origin');

  if (limit !== undefined) {
    query = query.limit(limit);
  }

  const rows = await query.execute();

  const best = new Map<string, Edge>();

  for (const row of rows.slice(0, limit)) {
    const key = JSON.stringify([row.type, row.from_id, row.to_id]);

    if (best.has(key)) {
      continue;
    }

    const link = scope.context.linkRegistry.get(row.type);
    const outgoing = row.from_id === id;

    best.set(key, {
      from: id,
      to: outgoing ? row.to_id : row.from_id,
      direction: outgoing ? 'outgoing' : 'incoming',
      relationship: row.type,
      label: (outgoing ? link?.forward : link?.reverse) ?? row.type,
      confidence: row.confidence,
      origin: row.origin,
    });
  }

  return {
    edges: [...best.values()],
    read: rows.length,
    cut: limit !== undefined && rows.length >= limit,
  };
}
