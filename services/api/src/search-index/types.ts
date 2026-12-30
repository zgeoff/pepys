// Finds records that are near a query in words or in meaning.
export interface SimilarSearch {
  // the entity kinds that the index holds
  readonly kinds: ReadonlySet<string>;

  // The IDs of the records nearest to the query among those that `isAllowed` takes, nearest first.
  readonly read: (query: string, isAllowed: (id: string) => boolean) => Promise<string[]>;
}
