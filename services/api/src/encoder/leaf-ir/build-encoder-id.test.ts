import { expect, test } from 'bun:test';
import { buildEncoderID } from './build-encoder-id.ts';

test('it names the same files and rules the same', () => {
  const file = { name: 'model.onnx', url: 'https://models.example/model.onnx', sha256: 'ab' };

  expect(buildEncoderID([file], 'record 256')).toBe(buildEncoderID([{ ...file }], 'record 256'));
});

test.each([
  ['other rules', 'ab', 'record 512'],
  ['another checksum', 'cd', 'record 256'],
])('it names a model with %s differently', (_change, sha256, rules) => {
  const file = { name: 'model.onnx', url: 'https://models.example/model.onnx', sha256: 'ab' };

  expect(buildEncoderID([{ ...file, sha256 }], rules)).not.toBe(
    buildEncoderID([file], 'record 256'),
  );
});
