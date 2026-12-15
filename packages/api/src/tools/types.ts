import type { AttachedCall, ConsumersDB, EntityID } from '@pepys/kit';
import type { Kysely } from 'kysely';
import type { QueryContext } from '../queries/types.ts';

export interface Exploration {
  context: QueryContext;
  db: Kysely<ConsumersDB<readonly []>>;
  attachment: AttachedCall;
  visible: ReadonlySet<string>;
  coverage: { skippedSources?: string[] };
}

export interface Reference {
  id: EntityID;
  kind: string;
  title?: string;
  unresolved?: boolean;
}

export interface Edge {
  from: EntityID;
  to: EntityID;
  direction: 'incoming' | 'outgoing';
  relationship: string;
  label: string;
  confidence: number;
  origin: string;
}
