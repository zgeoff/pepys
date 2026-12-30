import { expect, test } from 'bun:test';
import { removeHTMLComments } from './remove-html-comments.ts';

test('it removes each comment, over several lines too', () => {
  expect(removeHTMLComments('a<!-- one -->b<!--\ntwo\n-->c')).toBe('abc');
});
