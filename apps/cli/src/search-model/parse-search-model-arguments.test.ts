import { expect, test } from 'bun:test';
import { parseSearchModelArguments } from './parse-search-model-arguments.ts';

test('it takes the folder to fill', () => {
  expect(parseSearchModelArguments(['search-model', 'models/search'])).toStrictEqual({
    ok: true,
    value: { folder: 'models/search' },
  });
});

test.each([
  [['search-model']],
  [['search-model', '--help']],
  [['search-model', 'models', 'extra']],
])('it answers %p with its usage', (args) => {
  expect(parseSearchModelArguments(args)).toStrictEqual({
    ok: false,
    failure: 'usage: pepys search-model <model-folder>',
  });
});
