import { expect, test } from 'bun:test';
import { buildPackedList } from './build-packed-list.ts';

function setupTest() {
  return {
    kit: { name: '@pepys/kit', version: '1.2.3', folder: '/repo/packages/kit', entries: [] },
    cli: { name: '@pepys/cli', version: '1.2.3', folder: '/repo/packages/cli', entries: [] },
  };
}

test('it lists each tarball with its folder, file and digest', () => {
  const ctx = setupTest();

  const list = buildPackedList({
    root: '/repo',
    packages: [ctx.kit, ctx.cli],
    tarballs: {
      '@pepys/kit': '/tmp/packs/pepys-kit-1.2.3.tgz',
      '@pepys/cli': '/tmp/packs/pepys-cli-1.2.3.tgz',
    },
    sha256s: { '@pepys/kit': 'aa11', '@pepys/cli': 'bb22' },
  });

  expect(list).toStrictEqual([
    {
      folder: 'packages/kit',
      name: '@pepys/kit',
      version: '1.2.3',
      file: 'pepys-kit-1.2.3.tgz',
      sha256: 'aa11',
    },
    {
      folder: 'packages/cli',
      name: '@pepys/cli',
      version: '1.2.3',
      file: 'pepys-cli-1.2.3.tgz',
      sha256: 'bb22',
    },
  ]);
});

test('it fails for a package with no tarball', () => {
  const ctx = setupTest();

  expect(() =>
    buildPackedList({
      root: '/repo',
      packages: [ctx.kit],
      tarballs: {},
      sha256s: { '@pepys/kit': 'aa11' },
    }),
  ).toThrow('@pepys/kit has no packed tarball or digest');
});
