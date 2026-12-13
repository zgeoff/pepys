import type { EntityID } from '@pepys/kit';
import { compareText } from '../queries/neighbourhood/compare-text.ts';
import { readEdges } from './read-edges.ts';
import { readReference } from './read-reference.ts';
import type { Exploration, Reference } from './types.ts';

interface Selection {
  entity: string;
  relationship?: string;
  direction?: string;
  kind?: string | undefined;
  limit: number;
}

export async function readNeighbours(scope: Exploration, input: Selection, after?: string) {
  const start = await readReference(scope, input.entity);
  const edgesResult = await readEdges(scope, start, true);

  const edges = edgesResult.edges;

  const groups = new Map<
    string,
    {
      relationship: string;
      direction: string;
      kind: string;
      label: string;
      count: number;
      examples: string[];
    }
  >();

  const matches = new Map<EntityID, Reference>();

  for (const edge of edges) {
    const kind = edge.to.split(':', 2).join(':');

    if (
      (input.kind === undefined || input.kind === kind) &&
      (input.relationship === undefined || input.relationship === edge.relationship) &&
      (input.direction === undefined || input.direction === edge.direction)
    ) {
      matches.set(edge.to, { id: edge.to, kind, unresolved: true });
    }
  }

  const ids = [...matches.keys()].toSorted(compareText);
  const page = ids.filter((id) => after === undefined || id > after).slice(0, input.limit + 1);
  const selected = input.relationship === undefined ? ids : page;

  for (let offset = 0; offset < selected.length; offset += 300) {
    const records = await scope.db
      .selectFrom('entity')
      .select(['id', 'title', 'kind'])
      .where('id', 'in', selected.slice(offset, offset + 300))
      .execute();

    for (const record of records) {
      matches.set(record.id, record);
    }
  }

  if (input.relationship !== undefined) {
    return {
      output: scope.coverage,
      total: matches.size,
      rows: page.map((id) => ({ key: id, item: matches.get(id) })),
    };
  }

  for (const edge of edges) {
    const relationship = edge.relationship;
    const direction = edge.direction;
    const label = edge.label;
    const kind = edge.to.split(':', 2).join(':');
    const key = JSON.stringify([relationship, direction, kind]);

    const group = groups.get(key) ?? {
      relationship,
      direction,
      label,
      kind,
      count: 0,
      examples: [],
    };

    group.count++;

    if (group.examples.length < 3) {
      group.examples.push(matches.get(edge.to)?.title ?? edge.to);
    }

    groups.set(key, group);
  }

  const rows = [...groups.keys()]
    .toSorted(compareText)
    .filter((key) => after === undefined || key > after)
    .slice(0, input.limit + 1)
    .map((key) => ({ key, item: groups.get(key) }));

  return { output: scope.coverage, total: groups.size, rows };
}
