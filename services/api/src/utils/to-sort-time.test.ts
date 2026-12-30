import { expect, test } from 'bun:test';
import { toSortTime } from './to-sort-time.ts';

test.each([
  ['2026-11-01T08:00:00Z', '2026-11-01T08:00:00'],
  ['2026-11-01T08:00:00.000Z', '2026-11-01T08:00:00'],
  ['2026-11-01T08:00:00.250Z', '2026-11-01T08:00:00.25'],
])('it reads %p as %p', (value, expected) => {
  expect(toSortTime(value)).toBe(expected);
});
