import { expect, test } from 'bun:test';
import { isSameJSON } from './is-same-json.ts';

test.each([
  {
    values: 'equal values with other key orders',
    left: '{"a":1,"b":[{"c":2,"d":null}]}',
    right: '{"b":[{"d":null,"c":2}],"a":1}',
    same: true,
  },
  {
    values: 'a different nested value',
    left: '{"a":[{"c":2}]}',
    right: '{"a":[{"c":3}]}',
    same: false,
  },
  { values: 'another order in a list', left: '[1,2]', right: '[2,1]', same: false },
  { values: 'a key only one side has', left: '{"a":1}', right: '{"a":1,"b":null}', same: false },
  { values: 'a list and an object of the same keys', left: '[1]', right: '{"0":1}', same: false },
  { values: 'an object and null', left: '{}', right: 'null', same: false },
])('it compares $values', (row) => {
  expect(isSameJSON(JSON.parse(row.left), JSON.parse(row.right))).toBe(row.same);
});
