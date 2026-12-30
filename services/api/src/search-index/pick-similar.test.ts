import { expect, test } from 'bun:test';
import { pickSimilar } from './pick-similar.ts';

test('it counts a rank by meaning above the same rank by words', () => {
  expect(pickSimilar(['a'], ['b'])).toStrictEqual(['b', 'a']);
});

test('it lifts a record that both lists hold', () => {
  expect(pickSimilar(['c', 'a'], ['b', 'c'])).toStrictEqual(['c', 'b', 'a']);
});

test('it keeps the order of the words when there is no meaning', () => {
  expect(pickSimilar(['a', 'b'], [])).toStrictEqual(['a', 'b']);
});

test('it breaks a tie by the better rank by words', () => {
  // the second record by words and by nothing else scores as the 126th by meaning alone does
  const byMeaning = Array.from({ length: 126 }, (_, index) => `m${index + 1}`);
  const merged = pickSimilar(['w1', 'w2'], byMeaning);

  expect(merged.indexOf('w2')).toBeLessThan(merged.indexOf('m126'));
});
