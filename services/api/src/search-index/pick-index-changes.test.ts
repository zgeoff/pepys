import { expect, test } from 'bun:test';
import { pickIndexChanges, pickRecordWrites } from './pick-index-changes.ts';

test('it reads new and updated records and removes the ones that are gone', () => {
  const listed = new Map([
    ['same', '1'],
    ['moved', '2'],
    ['new', '1'],
  ]);

  const held = new Map([
    ['same', '1'],
    ['moved', '1'],
    ['gone', '1'],
  ]);

  expect(pickIndexChanges({ listed, held, isFull: false })).toStrictEqual({
    toRead: ['moved', 'new'],
    toRemove: ['gone'],
  });
});

test('it reads every listed record on a full pass', () => {
  const listed = new Map([['same', '1']]);

  expect(pickIndexChanges({ listed, held: listed, isFull: true })).toStrictEqual({
    toRead: ['same'],
    toRemove: [],
  });
});

test.each([
  ['a changed title', { title: 'Trim', body: 'wick' }],
  ['a changed body', { title: 'Mend', body: 'glass' }],
])('it embeds a record with %s', (_change, text) => {
  const record = { id: 'n', updatedAt: '2', ...text };

  const held = new Map([['n', { title: 'Mend', body: 'wick' }]]);

  expect(pickRecordWrites([record], held)).toStrictEqual({ toEmbed: [record], toTouch: [] });
});

test('it only touches a record whose text the index holds', () => {
  const record = { id: 'n', updatedAt: '2', title: 'Mend', body: 'wick' };

  const held = new Map([['n', { title: 'Mend', body: 'wick' }]]);

  expect(pickRecordWrites([record], held)).toStrictEqual({ toEmbed: [], toTouch: [record] });
});
