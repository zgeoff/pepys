interface AliasHolding {
  entity_id: string;
  updated_at: string;
}

// The holder's own row is no guide after a rename, since its newest fact may name another
// repository. The alias time keeps the outcome free of arrival order, and a tie between two
// entities goes to the later fact, as it does for a row.
export function shouldTakeAlias(alias: AliasHolding, holding: AliasHolding | undefined): boolean {
  if (holding === undefined) {
    return true;
  }

  if (holding.updated_at !== alias.updated_at) {
    return holding.updated_at < alias.updated_at;
  }

  return holding.entity_id !== alias.entity_id;
}
