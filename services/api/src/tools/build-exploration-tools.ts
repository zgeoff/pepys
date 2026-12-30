import type { AttachedCall, ToolDefinition } from '@pepys/kit';
import { z } from 'zod';
import type { QueryContext } from '../queries/types.ts';
import { readNeighbours } from './read-neighbours.ts';
import { readPath } from './read-path.ts';
import { readSearch } from './read-search.ts';
import { readSummary } from './read-summary.ts';
import type { Exploration } from './types.ts';

const reference = z.string().trim().min(1).max(2048);
const entity = reference.describe('Entity ID or alias, such as dock:trip:7 or coast/log#7.');

const kind = reference
  .optional()
  .describe('Kind to match, such as dock:trip. Omit for all visible kinds.');

const coverage = z.object({ skippedSources: z.array(z.string()).optional() });

const item = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string().optional(),
  unresolved: z.boolean().optional(),
});

const searchItem = item.extend({ match: z.enum(['text', 'similar']) });
const direction = z.enum(['incoming', 'outgoing']).describe('Direction from the starting record.');
const connection = z.object({ relationship: z.string(), direction, label: z.string() });
const pageInput = { limit: z.number() };

interface Call {
  db: Exploration['db'];
  attachment: AttachedCall;
  input: unknown;
  after: unknown;
}

export function buildExplorationTools(context: QueryContext): ToolDefinition[] {
  const visible = new Set<string>(context.deployment.mcp.kinds);

  const scope = (call: Call): Exploration => {
    const missing = new Set<string>();

    for (const consumer of context.deployment.consumers) {
      if (!call.attachment.skipped.includes(consumer.name)) {
        continue;
      }

      for (const name of [
        ...consumer.entityViews.map((view) => view.kind),
        ...consumer.links.flatMap((link) => link.from),
        ...consumer.links.flatMap((link) => link.to),
      ]) {
        const [source] = name.split(':');

        if (source !== undefined && visible.has(name)) {
          missing.add(source);
        }
      }
    }

    return {
      db: call.db,
      attachment: call.attachment,
      context,
      visible,
      coverage: missing.size > 0 ? { skippedSources: [...missing] } : {},
    };
  };

  const searches = describeSearch(context);

  const search = z.object({
    query: reference.describe(searches.query),
    kind,
    source: reference.optional().describe('Source such as dock. Omit for every visible source.'),
    from: z.iso
      .datetime()
      .optional()
      .describe(
        'First update to include in UTC, such as 2026-01-01T00:00:00Z. Omit for no lower bound.',
      ),
    until: z.iso
      .datetime()
      .optional()
      .describe(
        'Exclude updates from this UTC time, such as 2026-02-01T00:00:00Z. Omit for no upper bound.',
      ),
  });

  const lookup = z.object({ entity });

  const related = lookup.extend({
    kind,
    direction,
    relationship: reference.describe('Link type from a connection group, such as dock:crew.'),
  });

  const path = z.object({
    from: reference.describe('Starting ID or alias, such as dock:trip:7.'),
    to: reference.describe('Destination ID or alias, such as dock:person:3.'),
    includeHubs: z
      .boolean()
      .default(false)
      .describe('Follow high-volume relationships. Defaults to false.'),
  });

  const inspection = lookup.extend({
    field: reference.describe('One listed source field, such as body.'),
    cursor: reference
      .max(12_000)
      .optional()
      .describe('Previous nextCursor, such as cGFnZQ. Omit to start the field.'),
  });

  const key = z.tuple([z.number(), z.string(), z.string()]);
  const narrow = 'Choose a more specific record or filter.';
  const detail = z.union([z.string(), z.boolean(), z.number(), z.null()]);
  const field = z.object({ name: z.string(), description: z.string() });

  const step = connection.extend({
    from: z.string(),
    to: z.string(),
    confidence: z.number(),
    origin: z.string(),
  });

  const summaryOutput = coverage.extend({
    id: z.string(),
    kind: z.string(),
    title: z.string(),
    url: z.string().optional(),
    actor: z.string().optional(),
    updatedAt: z.string(),
    details: z.record(z.string(), detail).optional(),
    fields: z.array(field),
  });

  const pathOutput = coverage.extend({
    steps: z.array(step).nullable(),
    limit: z.string().optional(),
  });

  return [
    {
      name: 'pepys_search',
      description: searches.description,
      guidance: { pepys_get: 'For a known ID or alias use pepys_get.' },
      input: search,
      output: coverage,
      page: { key, item: searchItem },
      reads: [],
      narrow,
      handler: (call: Call) =>
        readSearch(
          scope(call),
          search.extend(pageInput).parse(call.input),
          key.optional().parse(call.after),
        ),
    },
    {
      name: 'pepys_get',
      description:
        'Returns one entity summary and available source fields. Use it for a known ID or alias. It omits raw source data.',
      guidance: { pepys_inspect: 'Use pepys_inspect for the text of a listed field.' },
      input: lookup,
      output: summaryOutput,
      reads: [],
      narrow,
      handler: (call: Call) => readSummary(scope(call), lookup.parse(call.input)),
    },
    {
      name: 'pepys_inspect',
      description:
        'Reads one source field as text. Use it to check the evidence behind a summary. Continue with nextCursor while characters remain.',
      guidance: { pepys_get: 'Use pepys_get to discover available fields.' },
      input: inspection,
      output: z.object({
        source: z.string(),
        text: z.string(),
        remaining: z.number(),
        nextCursor: z.string().optional(),
      }),
      reads: [],
      narrow,
      handler: (call: Call) => readSummary(scope(call), inspection.parse(call.input)),
    },
    {
      name: 'pepys_connections',
      description:
        'Groups directly linked records by relationship, direction and kind. Use it to discover connections across sources. Each page has up to 20 groups with counts and up to three examples each.',
      guidance: { pepys_related: 'Use pepys_related to list a group.' },
      input: lookup,
      output: coverage,
      page: {
        key: z.string(),
        item: connection.extend({
          kind: z.string(),
          examples: z.array(z.string()),
          count: z.number(),
        }),
      },
      reads: [],
      narrow,
      handler: (call: Call) =>
        readNeighbours(
          scope(call),
          lookup.extend(pageInput).parse(call.input),
          z.string().optional().parse(call.after),
        ),
    },
    {
      name: 'pepys_related',
      description:
        'Lists records directly linked by one relationship. Use it to inspect a connection group. Each page contains at most 20 records, including unresolved IDs.',
      guidance: {
        pepys_connections: 'Use pepys_connections to find the relationship and direction.',
      },
      input: related,
      output: coverage,
      page: { key: z.string(), item },
      reads: [],
      narrow,
      handler: (call: Call) =>
        readNeighbours(
          scope(call),
          related.extend(pageInput).parse(call.input),
          z.string().optional().parse(call.after),
        ),
    },
    {
      name: 'pepys_path',
      description:
        'Finds a shortest path between records and returns the origin and confidence of each step. Use it to check how two known records connect. It follows up to three hops and reads up to 1,000 links.',
      guidance: { pepys_connections: 'For one starting point use pepys_connections.' },
      input: path,
      output: pathOutput,
      reads: [],
      narrow,
      handler: (call: Call) => readPath(scope(call), path.parse(call.input)),
    },
  ];
}

// What the search tool tells a model, which depends on whether similar records are on.
function describeSearch(context: QueryContext) {
  if (!context.search) {
    return {
      description:
        'Finds records by literal text and returns titles, kinds and IDs. Use it when you know a name, an ID such as a commit hash, or part of a title. Exact matches come first, with at most 20 records per page.',
      query: 'Literal text in a title, alias or search column, such as harbour.',
    };
  }

  return {
    description:
      'Finds records by text or by meaning and returns titles, kinds and IDs. Use it when you know a name or an ID such as a commit hash, or can only say what a record is about. A record with match text holds your query in its title, an alias or a search column, and these come first; one with match similar is only near it in words or meaning, so judge it by its title. A query of one word with a digit finds similar records by that word only. It returns at most 20 records per page.',
    query:
      'A name, an ID, or a description of what you look for, such as harbour or stop two deploys running at once.',
  };
}
