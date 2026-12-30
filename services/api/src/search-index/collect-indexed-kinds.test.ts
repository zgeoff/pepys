import { expect, test } from 'bun:test';
import { buildQuayDeployment } from '../test-utils/quay/build-quay-deployment.ts';
import { collectIndexedKinds } from './collect-indexed-kinds.ts';

test('it indexes a kind whose search field a client may read', () => {
  const kinds = collectIndexedKinds(buildQuayDeployment());

  expect(kinds.map((kind) => [kind.kind, kind.field])).toStrictEqual([['quay:notice', 'body']]);
});

test('it leaves out a kind whose search field no client may read', () => {
  expect(collectIndexedKinds(buildQuayDeployment([]))).toStrictEqual([]);
});
