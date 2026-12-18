import { expect, test } from 'bun:test';
import { buildVesselInsert } from './build-vessel-insert.ts';

test('it builds the insert message of a vessel row, keyed by a JSON list of its ID', () => {
  expect(buildVesselInsert('harbour:vessel:7', 'Tern')).toStrictEqual({
    type: 'harbour_vessel',
    key: '["harbour:vessel:7"]',
    value: { id: 'harbour:vessel:7', name: 'Tern', updated_at: '2026-11-01T08:00:00.000Z' },
    headers: { operation: 'insert' },
  });
});
