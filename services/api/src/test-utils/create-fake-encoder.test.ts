import { expect, test } from 'bun:test';
import { createFakeEncoder } from './create-fake-encoder.ts';

test('it places a query nearer a record of the same topic than one of another', async () => {
  const encoder = createFakeEncoder([['boat', 'ship'], ['lamp']]);

  const query = await encoder.encodeQuery('ship');
  const near = await encoder.encodeRecord('A boat', '');
  const far = await encoder.encodeRecord('A lamp', '');

  const dot = (vector: Float32Array) =>
    vector.reduce((sum, value, index) => sum + value * (query[index] ?? 0), 0);

  expect(dot(near)).toBeGreaterThan(dot(far));
});

test('it records the title of each record it encodes', async () => {
  const encoder = createFakeEncoder([]);

  await encoder.encodeRecord('Mend the lamp', 'The wick is short.');

  expect(encoder.records).toStrictEqual(['Mend the lamp']);
});
