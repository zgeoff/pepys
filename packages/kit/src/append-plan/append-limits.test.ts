import { expect, test } from 'bun:test';
import { appendLimits, toMeteredBytes } from './append-limits.ts';

test('it meters a body as its UTF-8 bytes plus 8', () => {
  expect(toMeteredBytes('')).toBe(8);
  expect(toMeteredBytes('é')).toBe(10);
});

test('it holds the limits of one append', () => {
  expect(appendLimits).toStrictEqual({ records: 1000, meteredBytes: 1_048_576 });
});
