import type {
  CheckedDeployment,
  ConsumerDeclaration,
  EntityViewDeclaration,
  Presentation,
} from '@pepys/kit';

export interface IndexedKind {
  kind: string;
  consumer: ConsumerDeclaration;
  view: EntityViewDeclaration;
  presentation: Presentation;

  // the field of the presentation whose text joins the title
  field: string;
}

// The kinds that the index holds: those a client can search whose `searchField` it may also read.
export function collectIndexedKinds(deployment: CheckedDeployment): IndexedKind[] {
  return deployment.presentations.flatMap((presentation) => {
    const kind = presentation.kind;
    const field = presentation.searchField;
    const view = presentation.consumer.entityViews.find((entry) => entry.kind === kind);

    const isExposed =
      field !== undefined &&
      deployment.mcp.kinds.includes(kind) &&
      deployment.mcp.fields[kind]?.includes(field) === true;

    return isExposed && view
      ? [{ kind, consumer: presentation.consumer, view, presentation, field }]
      : [];
  });
}
