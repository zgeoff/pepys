import { defineTool, isEntityID } from '@pepys/kit';
import { z } from 'zod';
import { pullRequestDeliveryQuery } from './pull-request-delivery-query.ts';

const deliveryInput = z.object({
  pullRequests: z
    .array(z.string().min(1).max(512))
    .min(1)
    .max(20)
    .describe('Pull request IDs, URLs or aliases such as coast/log#7.'),
  environment: z.string().min(1).describe('Destination environment such as staging.'),
  target: z
    .string()
    .min(1)
    .optional()
    .describe('Deployment target such as web. Omit for all targets.'),
});

const deliveryResult = z.object({
  reference: z.string(),
  delivery: pullRequestDeliveryQuery.output.shape.deliveries.element.nullable(),
});

const deliveryOutput = z.object({ results: z.array(deliveryResult) });

export const deliveryTool = defineTool({
  name: 'pepys_github_delivery',
  description:
    'Returns merge, first release and first deployment times for GitHub pull requests in a chosen environment. Use it to check whether a change shipped. Supply up to 20 references. A missing record has no delivery, and a missing milestone has a null time or event.',
  narrow: 'Request fewer pull requests at a time.',
  reads: pullRequestDeliveryQuery.reads,
  input: deliveryInput,
  output: deliveryOutput,
  handler: async (call) => {
    const input = call.input;
    const db = call.db;

    const aliases = input.pullRequests.map((value) =>
      value.trim().toLowerCase().replace(/\/$/u, ''),
    );

    const rows = await db
      .selectFrom('github_pull_request_alias')
      .select(['alias', 'entity_id'])
      .where('alias', 'in', aliases)
      .execute();

    const matches = new Map(rows.map((row) => [row.alias, row.entity_id]));

    const ids = aliases.map((alias) => (isEntityID(alias) ? alias : matches.get(alias)));

    const deliveriesResult = await pullRequestDeliveryQuery.handler({
      db,
      input: { ...input, pullRequests: ids.filter((id) => id !== undefined) },
    });

    const deliveries = deliveriesResult.deliveries;

    return {
      results: input.pullRequests.map((reference, index) => ({
        reference,
        delivery: deliveries.find((entry) => entry.pullRequest === ids[index]) ?? null,
      })),
    };
  },
});
