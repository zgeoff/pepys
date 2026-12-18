import { expect, test } from 'bun:test';
import { formatFeedBody } from './format-feed-body.ts';

test('it joins the messages of each entry into one JSON list', () => {
  const body = formatFeedBody([
    { batch: 1, changes: '[{"id":1},{"id":2}]' },
    { batch: 2, changes: '[{"id":3}]' },
  ]);

  expect(JSON.parse(body)).toStrictEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
});

test('it gives an empty list for no entries and for entries with no messages', () => {
  expect([formatFeedBody([]), formatFeedBody([{ batch: 1, changes: '[]' }])]).toStrictEqual([
    '[]',
    '[]',
  ]);
});
