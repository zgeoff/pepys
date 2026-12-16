import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { collectPublicPackages, readPublicPackages } from './read-public-packages.ts';

function setupTest() {
  return { repoRoot: join(import.meta.dir, '..', '..') };
}

test('#collectPublicPackages leaves out a private package', () => {
  const manifests = [
    {
      folder: '/repo/packages/lantern',
      manifest: { name: '@pepys/lantern', private: true, exports: './src/index.ts' },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([]);
});

test('#collectPublicPackages gives each subpath of an exports map as an import path', () => {
  const manifests = [
    {
      folder: '/repo/packages/lantern',
      manifest: {
        name: '@pepys/lantern',
        version: '2.1.0',
        exports: { '.': './src/index.ts', './wick': './src/wick.ts' },
      },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([
    {
      name: '@pepys/lantern',
      version: '2.1.0',
      folder: '/repo/packages/lantern',
      entries: ['@pepys/lantern', '@pepys/lantern/wick'],
    },
  ]);
});

test('#collectPublicPackages leaves out a subpath pattern, which names no one module', () => {
  const manifests = [
    {
      folder: '/repo/packages/lantern',
      manifest: {
        name: '@pepys/lantern',
        version: '2.1.0',
        exports: { '.': './src/index.ts', './test-utils/*': './src/test-utils/*.ts' },
      },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([
    {
      name: '@pepys/lantern',
      version: '2.1.0',
      folder: '/repo/packages/lantern',
      entries: ['@pepys/lantern'],
    },
  ]);
});

test('#collectPublicPackages gives a package with one export its name as the import path', () => {
  const manifests = [
    {
      folder: '/repo/packages/lantern',
      manifest: { name: '@pepys/lantern', version: '2.1.0', exports: './src/index.ts' },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([
    {
      name: '@pepys/lantern',
      version: '2.1.0',
      folder: '/repo/packages/lantern',
      entries: ['@pepys/lantern'],
    },
  ]);
});

test('#collectPublicPackages throws on a public package with no version', () => {
  const manifests = [
    {
      folder: '/repo/packages/lantern',
      manifest: { name: '@pepys/lantern', exports: './src/index.ts' },
    },
  ];

  expect(() => collectPublicPackages(manifests)).toThrowWithMessage(
    Error,
    /lacks a name or a version/u,
  );
});

test('#readPublicPackages lists the telemetry forwarder as a public package', async () => {
  const packages = await readPublicPackages(join(import.meta.dir, '..', '..'));

  const names = packages.map((pkg) => pkg.name);

  expect(names).toContain('@pepys/telemetry-forwarder');
});

test('#readPublicPackages lists the Turso store package under its new name only', async () => {
  const ctx = setupTest();

  const packages = await readPublicPackages(ctx.repoRoot);

  const tursoNames = packages
    .map((pkg) => pkg.name)
    .filter((name) => name === '@pepys/store-turso' || name === '@pepys/kysely-turso');

  expect(tursoNames).toStrictEqual(['@pepys/store-turso']);
});

test('#readPublicPackages leaves the forwarder bin out of the telemetry plug-in', async () => {
  const folder = join(import.meta.dir, '..', '..', 'packages', 'source-telemetry');

  const manifest: unknown = await Bun.file(join(folder, 'package.json')).json();

  const child = Bun.spawn([process.execPath, 'pm', 'pack', '--dry-run'], {
    cwd: folder,
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  expect({ exitCode, stderr }).toStrictEqual({ exitCode: 0, stderr: expect.any(String) });
  expect(manifest).not.toHaveProperty('bin');
  expect(stdout).not.toContain('src/forwarder');
  expect(stdout).toContain('src/index.ts');
});
