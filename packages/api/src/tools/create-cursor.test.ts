import { expect, test } from 'bun:test';
import { createCursor } from './create-cursor.ts';

test('it resumes the same selection at the full sort key', () => {
  const cursor = createCursor(['river', 1]).encode(['ebb', 7]);

  expect(createCursor(['river', 1], cursor).after).toStrictEqual(['ebb', 7]);
});

test('it asks for a restart when the source text changes', () => {
  const cursor = createCursor(['first draft']).encode(15);

  expect(() => createCursor(['next draft'], cursor)).toThrow(
    'Repeat the first call without a cursor.',
  );
});
