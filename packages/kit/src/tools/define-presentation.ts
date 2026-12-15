import type { ConsumerDeclaration } from '../consumers/types.ts';
import type { TableRow } from '../tables/table-row.ts';
import type { Presentation } from './types.ts';

export function definePresentation<
  const Consumer extends ConsumerDeclaration,
  const Kind extends Consumer['entityViews'][number]['kind'],
>(
  presentation: Presentation<
    TableRow<Consumer['tables'][Extract<Consumer['entityViews'][number], { kind: Kind }>['table']]>
  > & { consumer: Consumer; kind: Kind },
) {
  return presentation;
}
