import { expect, test } from 'bun:test';
import { isIdentifier } from './is-identifier.ts';

test.each([['5f0c9a1'], ['acme/quay#412'], ['QUAY-7'], ['oauth2']])(
  'it takes %p for an identifier',
  (query) => {
    expect(isIdentifier(query)).toBe(true);
  },
);

test.each([['lamp'], ['mend lamp 2'], ['']])('it takes %p for words', (query) => {
  expect(isIdentifier(query)).toBe(false);
});
