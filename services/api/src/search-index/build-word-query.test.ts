import { expect, test } from 'bun:test';
import { buildWordQuery } from './build-word-query.ts';

test.each([
  ['mend the lamp', '"mend" OR "the" OR "lamp"'],
  ['acme/quay#412', '"acme/quay#412"'],
  ['(lamp) AND -boat*', '"lamp" OR "AND" OR "boat"'],
  ['don"t', '"don t"'],
])('it quotes each word of %p', (query, expected) => {
  expect(buildWordQuery(query)).toBe(expected);
});

test('it has no query for punctuation alone', () => {
  expect(buildWordQuery('?!,;')).toBeNull();
});
