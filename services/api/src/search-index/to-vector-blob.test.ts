import { expect, test } from 'bun:test';
import { toVectorBlob } from './to-vector-blob.ts';

test('it gives the bytes of the numbers that a view holds', () => {
  const vector = new Float32Array([9, 1, 2]).subarray(1);

  expect([...toVectorBlob(vector)]).toStrictEqual([0, 0, 128, 63, 0, 0, 0, 64]);
});
