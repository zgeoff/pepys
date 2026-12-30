import { expect, test } from 'bun:test';
import { buildQueryIDs } from './build-query-ids.ts';

test('it wraps a query in the special tokens', () => {
  expect(buildQueryIDs({ start: 101, end: 102 }, [7])).toStrictEqual([101, 7, 102]);
});

test('it cuts a long query at 512 tokens and keeps the last separator', () => {
  const query = Array.from({ length: 600 }, () => 7);
  const ids = buildQueryIDs({ start: 101, end: 102 }, query);

  expect({ length: ids.length, tail: ids.slice(-2) }).toStrictEqual({
    length: 512,
    tail: [7, 102],
  });
});
