import type { z } from 'zod';
import type { ConsumerDeclaration } from '../consumers/types.ts';
import type { QueryCall, QueryDefinition } from '../queries/types.ts';
import type { ToolDefinition, ToolOptions } from './types.ts';

type Tool<
  Name extends string,
  Input extends z.ZodObject,
  Output extends z.ZodObject,
  Consumers extends readonly ConsumerDeclaration[],
> = QueryDefinition<Name, Input, Output, Consumers> & ToolOptions;

type PagedTool<
  Name extends string,
  Input extends z.ZodObject,
  Output extends z.ZodObject,
  Consumers extends readonly ConsumerDeclaration[],
  Item extends z.ZodType,
  Key extends z.ZodType,
> = Omit<Tool<Name, Input, Output, Consumers>, 'handler'> & {
  page: { item: Item; key: Key };
  handler: (
    call: QueryCall<z.output<Input> & { limit: number }, Consumers> & {
      after: z.output<Key> | undefined;
    },
  ) => Promise<{
    output: z.input<Output>;
    total: number;
    rows: readonly { item: z.input<Item>; key: z.input<Key> }[];
  }>;
};

export function defineTool<
  const Name extends string,
  Input extends z.ZodObject,
  Output extends z.ZodObject,
  const Consumers extends readonly ConsumerDeclaration[],
  Item extends z.ZodType,
  Key extends z.ZodType,
>(
  tool: PagedTool<Name, Input, Output, Consumers, Item, Key>,
): PagedTool<Name, Input, Output, Consumers, Item, Key>;

export function defineTool<
  const Name extends string,
  Input extends z.ZodObject,
  Output extends z.ZodObject,
  const Consumers extends readonly ConsumerDeclaration[],
>(tool: Tool<Name, Input, Output, Consumers>): Tool<Name, Input, Output, Consumers>;

export function defineTool(tool: ToolDefinition): ToolDefinition {
  return tool;
}
