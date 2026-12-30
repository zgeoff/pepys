import type { z } from 'zod';
import type { ConsumerDeclaration } from '../consumers/types.ts';
import type { EntityKind } from '../link-types/types.ts';
import type { AnyQueryDefinition } from '../queries/types.ts';

export interface MCPExposure {
  readonly tools: readonly string[];
  readonly kinds: readonly EntityKind[];
  readonly fields: Readonly<Record<string, readonly string[]>>;
}

export interface ToolOptions {
  readonly narrow: string;
  readonly guidance?: Readonly<Record<string, string>>;
}

export interface ToolDefinition extends AnyQueryDefinition, ToolOptions {
  readonly page?: { readonly item: z.ZodType; readonly key: z.ZodType };
}

export interface Presentation<Row = never> {
  readonly consumer: ConsumerDeclaration;
  readonly kind: EntityKind;
  readonly search?: readonly string[];

  // a key of `fields`: its text joins the title in the API's search index
  readonly searchField?: string;
  readonly summary: (row: Row) => Record<string, string | number | boolean | null>;
  readonly fields: Readonly<
    Record<string, { description: string; read: (row: Row) => string | null }>
  >;
}
