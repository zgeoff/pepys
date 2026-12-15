import { expect, test } from 'bun:test';
import { ToolInputError } from '@pepys/kit';
import { buildPage } from './build-page.ts';

test('it includes the cursor in the byte count and resumes after the last complete match', () => {
  const rows = [
    { item: '港'.repeat(3975), key: 'first' },
    { item: 'next'.repeat(10), key: 'second' },
    { item: 'last', key: 'third' },
  ];

  const result = buildPage({ output: {}, rows, total: 3 }, 2, String, 'Filter by name.');

  expect(result).toStrictEqual({
    items: [rows[0]?.item],
    nextCursor: 'first',
    live: true,
    total: 3,
  });
});

test('it refuses a single oversized match with a way to narrow the selection', () => {
  const selection = { output: {}, rows: [{ item: '港'.repeat(4000), key: 'first' }], total: 1 };

  expect(() => buildPage(selection, 1, String, 'Filter by name.')).toThrow(
    new ToolInputError('Filter by name.'),
  );
});
