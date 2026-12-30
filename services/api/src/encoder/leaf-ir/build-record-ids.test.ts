import { expect, test } from 'bun:test';
import { buildRecordIDs } from './build-record-ids.ts';

test('it wraps a title and a body in the special tokens', () => {
  expect(
    buildRecordIDs({ special: { start: 101, end: 102 }, title: [7, 8], body: [9] }),
  ).toStrictEqual([101, 7, 8, 102, 9, 102]);
});

test('it cuts the body first and keeps the last separator', () => {
  const ids = buildRecordIDs({
    special: { start: 101, end: 102 },
    title: [7, 8],
    body: Array.from({ length: 400 }, () => 9),
  });

  expect({ length: ids.length, head: ids.slice(0, 5), tail: ids.slice(-2) }).toStrictEqual({
    length: 256,
    head: [101, 7, 8, 102, 9],
    tail: [9, 102],
  });
});

test('it cuts the title once the body is gone', () => {
  const ids = buildRecordIDs({
    special: { start: 101, end: 102 },
    title: Array.from({ length: 400 }, () => 7),
    body: [9],
  });

  expect({ length: ids.length, tail: ids.slice(-3) }).toStrictEqual({
    length: 256,
    tail: [7, 102, 102],
  });
});
