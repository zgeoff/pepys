import { expect, test } from 'bun:test';
import { appendLimits, toMeteredBytes } from './append-limits.ts';

test.each([
  ['an empty body', '', 8],
  ['a body of a two-byte character', 'é', 10],
])('it meters %s as its UTF-8 bytes plus 8', (_title, body, bytes) => {
  expect(toMeteredBytes(body)).toBe(bytes);
});

test('it holds the limits of one append', () => {
  expect(appendLimits).toStrictEqual({ records: 1000, meteredBytes: 1_048_576 });
});
