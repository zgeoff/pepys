import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { openapi } from '@orpc/openapi';
import { ORPCError, implement } from '@orpc/server';
import type { AnyProcedure, Router } from '@orpc/server';
import { readOnlyToolAnnotations } from '@pepys/contract';
import { ToolInputError } from '@pepys/kit';
import type { ToolDefinition } from '@pepys/kit';
import { z } from 'zod';
import type { QueryContext } from '../queries/types.ts';
import { buildExplorationTools } from './build-exploration-tools.ts';
import { answerLimitBytes } from './build-page.ts';
import { runTool } from './run-tool.ts';

export function createMCPRouter(context: QueryContext): Router<QueryContext> {
  const router: Record<string, AnyProcedure> = {};
  const deployment = context.deployment;
  const core = buildExplorationTools(context);

  for (const tool of [...core, ...deployment.tools]) {
    if (!deployment.mcp.tools.includes(tool.name)) {
      continue;
    }

    const guidance = Object.entries(tool.guidance ?? {})
      .filter(([name]) => deployment.mcp.tools.includes(name))
      .map(([, text]) => text);

    const description = [tool.description, ...guidance].join(' ');
    const inputResult = buildSchemas(tool);
    const input = inputResult.input;
    const output = inputResult.output;

    const contract = oc
      .meta(openapi({ description }))
      .meta(mcp.tool({ annotations: readOnlyToolAnnotations }))
      .input(input)
      .output(output);

    router[tool.name] = implement(contract)
      .$context<QueryContext>()
      .handler(async (options) => {
        try {
          const result = await runTool(options.context, tool, options.input, core.includes(tool));

          const validated = output.safeParse(result);

          if (!validated.success) {
            throw new ORPCError('INTERNAL_SERVER_ERROR', {
              message: 'Output validation failed',
              cause: validated.error,
            });
          }

          if (Buffer.byteLength(JSON.stringify(validated.data)) > answerLimitBytes) {
            throw new ToolInputError(tool.narrow);
          }

          return validated.data;
        } catch (error) {
          if (error instanceof ToolInputError) {
            throw new ORPCError('BAD_REQUEST', {
              message:
                error.message.length < 1000 ? error.message : 'Narrow the selection and try again.',
            });
          }

          throw error;
        }
      });
  }

  return router;
}

const cursor = z
  .string()
  .min(1)
  .max(12_000)
  .optional()
  .describe('The nextCursor from the last answer, such as "cGFnZQ". Omit for the first page.');

const limit = z
  .number()
  .int()
  .min(1)
  .max(20)
  .default(10)
  .describe('Matches to return, from 1 to 20, such as 5. Defaults to 10.');

function buildSchemas(tool: ToolDefinition) {
  if (!tool.page) {
    return { input: tool.input, output: tool.output };
  }

  if (!(tool.input instanceof z.ZodObject) || !(tool.output instanceof z.ZodObject)) {
    throw new TypeError('Paged tools require object schemas.');
  }

  return {
    input: tool.input.safeExtend({ limit, cursor }),
    output: tool.output.safeExtend({
      items: z.array(tool.page.item),
      total: z.number().int().nonnegative(),
      live: z.literal(true),
      nextCursor: z.string().optional(),
    }),
  };
}
