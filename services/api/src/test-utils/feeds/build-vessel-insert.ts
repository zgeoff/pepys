// The State Protocol message that the host stores when a harbour_vessel row is inserted.
export function buildVesselInsert(id: string, name: string) {
  return {
    type: 'harbour_vessel',
    key: JSON.stringify([id]),
    value: { id, name, updated_at: '2026-11-01T08:00:00.000Z' },
    headers: { operation: 'insert' },
  };
}
