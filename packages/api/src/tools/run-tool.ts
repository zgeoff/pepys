import { ToolInputError } from '@pepys/kit';
import type { AttachedCall, ConsumerDeclaration, ConsumersDB, ToolDefinition } from '@pepys/kit';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import type { QueryContext } from '../queries/types.ts';
import { buildPage } from './build-page.ts';
import { createCursor } from './create-cursor.ts';

export async function runTool(
  context: QueryContext,
  tool: ToolDefinition,
  input: unknown,
  core: boolean,
) {
  const store = context.store;
  const deployment = context.deployment;
  const handler: unknown = tool.handler;

  if (!isHandler(handler)) {
    throw new Error('Missing tool handler.');
  }

  const visible = new Set(deployment.mcp.kinds);

  const options = core
    ? {
        whenCurrent: deployment.consumers.filter(
          (consumer) =>
            consumer.entityViews.some((view) => visible.has(view.kind)) ||
            consumer.links.some(
              (link) =>
                link.from.some((kind) => visible.has(kind)) &&
                link.to.some((kind) => visible.has(kind)),
            ),
        ),
      }
    : {};

  const result = await store.withConsumers(
    tool.reads,
    async (db, attachment) => {
      if (!tool.page) {
        return handler({ db, input, attachment, after: undefined });
      }

      const { limit, cursor, ...filters } = z
        .looseObject({ limit: z.number(), cursor: z.string().optional() })
        .parse(input);

      const afterResult = createCursor(
        [tool.name, filters, deployment.mcp, attachment.attached],
        cursor,
      );

      const after = afterResult.after;
      const encode = afterResult.encode;
      const key = tool.page.key;
      const parsed = after === undefined ? undefined : key.safeParse(after);

      if (parsed && !parsed.success) {
        throw new ToolInputError('Invalid page. Start again without a cursor.');
      }

      const answer = await handler({
        db,
        input: { ...filters, limit },
        after: parsed?.data,
        attachment,
      });

      const selection = z
        .object({
          total: z.number(),
          output: z.record(z.string(), z.unknown()),
          rows: z.array(z.object({ item: tool.page.item, key })),
        })
        .parse(answer);

      return buildPage(selection, limit, encode, tool.narrow);
    },
    options,
  );

  if (!result.ok) {
    throw new ToolInputError(
      `Source data is unavailable for ${result.failure.consumers.join(', ')}. Retry when the report is current.`,
    );
  }

  return result.value;
}

interface HandlerCall {
  db: Kysely<ConsumersDB<readonly ConsumerDeclaration[]>>;
  input: unknown;
  after: unknown;
  attachment: AttachedCall;
}

function isHandler(value: unknown): value is (call: HandlerCall) => Promise<unknown> {
  return typeof value === 'function';
}
