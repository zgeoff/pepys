interface HeldRecord {
  title: string;
  body: string;
}

interface IndexChangesInput {
  // the update time of each record that the consumer shows, by its ID
  listed: ReadonlyMap<string, string>;

  // the update time of each record that the index holds, by its ID
  held: ReadonlyMap<string, string>;

  // true reads every listed record, whatever its update time says
  isFull: boolean;
}

// The records a pass reads, and those it removes because the consumer no longer shows them.
export function pickIndexChanges(input: IndexChangesInput): {
  toRead: string[];
  toRemove: string[];
} {
  return {
    toRead: [...input.listed]
      .filter(([id, updatedAt]) => input.isFull || input.held.get(id) !== updatedAt)
      .map(([id]) => id),
    toRemove: [...input.held.keys()].filter((id) => !input.listed.has(id)),
  };
}

export interface IndexRecord extends HeldRecord {
  id: string;
  updatedAt: string;
}

// Splits the records of a batch: one whose text the index already holds keeps its vector, and only
// the others are embedded.
export function pickRecordWrites(
  records: readonly IndexRecord[],
  held: ReadonlyMap<string, HeldRecord>,
): { toEmbed: IndexRecord[]; toTouch: IndexRecord[] } {
  const isSame = (record: IndexRecord) => {
    const text = held.get(record.id);

    return text?.title === record.title && text.body === record.body;
  };

  return {
    toEmbed: records.filter((record) => !isSame(record)),
    toTouch: records.filter((record) => isSame(record)),
  };
}
