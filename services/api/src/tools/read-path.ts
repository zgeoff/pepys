import type { EntityID } from '@pepys/kit';
import { readEdges } from './read-edges.ts';
import { readReference } from './read-reference.ts';
import type { Edge, Exploration } from './types.ts';

interface PathInput {
  from: string;
  to: string;
  includeHubs: boolean;
}

export async function readPath(scope: Exploration, input: PathInput) {
  const start = await readReference(scope, input.from);
  const end = await readReference(scope, input.to);

  const paths = new Map<EntityID, Edge[]>([[start, []]]);

  if (start === end) {
    const entity = await scope.db
      .selectFrom('entity')
      .select('id')
      .where('id', '=', start)
      .executeTakeFirst();

    return { ...scope.coverage, steps: entity ? [] : null };
  }

  let remaining = 1000;

  for (const [id, path] of paths) {
    if (path.length === 3) {
      return { ...scope.coverage, steps: null, limit: 'Three hops. Choose closer endpoints.' };
    }

    const edgesResult = await readEdges(scope, id, input.includeHubs, remaining);

    const edges = edgesResult.edges;
    const read = edgesResult.read;
    const cut = edgesResult.cut;

    remaining -= read;

    for (const edge of edges) {
      if (paths.has(edge.to)) {
        continue;
      }

      const steps = [...path, edge];

      if (edge.to === end) {
        return { ...scope.coverage, steps };
      }

      paths.set(edge.to, steps);
    }

    if (cut || remaining <= 0) {
      return { ...scope.coverage, steps: null, limit: 'Link read limit. Choose closer endpoints.' };
    }
  }

  return { ...scope.coverage, steps: null };
}
