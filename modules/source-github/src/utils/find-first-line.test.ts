import { expect, test } from 'bun:test';
import { findFirstLine } from './find-first-line.ts';

test('it cuts before a character whose two halves straddle the title limit', () => {
  const title = findFirstLine(`${'a'.repeat(199)}\u{1F6A2} ahoy`);

  expect(title).toBe('a'.repeat(199));
});
