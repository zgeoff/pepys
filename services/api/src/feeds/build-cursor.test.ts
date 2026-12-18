import { expect, test } from 'bun:test';
import { buildCursor } from './build-cursor.ts';

test.each([
  ['no cursor', null, 0, '100'],
  ['an older cursor', '40', 0.9, '100'],
  ['a cursor that is not a number', 'abc', 0.9, '100'],
  ['the current cursor', '100', 0, '101'],
  ['a later cursor, with jitter', '150', 0.5, '241'],
])('it builds the cursor for %s', (_title, echoed, random, expected) => {
  const nowMs = Date.UTC(2024, 9, 9) + 20_000 * 100 + 5;

  expect(buildCursor(echoed, nowMs, random)).toBe(expected);
});
