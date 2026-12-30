import type { CheckedDeployment, LinkRegistry, StoreReader } from '@pepys/kit';
import type { SimilarSearch } from '../search-index/types.ts';
import type { EntityKindIndex } from './entity-kinds/build-entity-kind-index.ts';

export interface QueryContext {
  store: StoreReader;
  deployment: CheckedDeployment;
  entityKinds: EntityKindIndex;
  linkRegistry: LinkRegistry;

  // absent or null: search returns only literal matches
  search?: SimilarSearch | null;
}

export interface QueryFailure<
  Code extends 'NOT_FOUND' | 'BAD_REQUEST' | 'SERVICE_UNAVAILABLE' =
    | 'NOT_FOUND'
    | 'BAD_REQUEST'
    | 'SERVICE_UNAVAILABLE',
> {
  code: Code;
  message: string;
}
