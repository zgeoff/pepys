import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectPublicPackages, readPublicPackages } from './read-public-packages.ts';

async function setupTest() {
  const root = await mkdtemp(join(tmpdir(), 'pepys-public-packages-'));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  return {
    repoRoot: join(import.meta.dir, '..', '..'),
    root,
    writeManifest: (folder: string, manifest: object) =>
      Bun.write(join(root, folder, 'package.json'), JSON.stringify(manifest)),
    makeFolder: (folder: string) => mkdir(join(root, folder), { recursive: true }),
  };
}

test('#collectPublicPackages leaves out a private package', () => {
  const manifests = [
    {
      folder: '/repo/modules/lantern',
      manifest: { name: '@pepys/lantern', private: true, exports: './src/index.ts' },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([]);
});

test('#collectPublicPackages gives each subpath of an exports map as an import path', () => {
  const manifests = [
    {
      folder: '/repo/modules/lantern',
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
      folder: '/repo/modules/lantern',
      entries: ['@pepys/lantern', '@pepys/lantern/wick'],
    },
  ]);
});

test('#collectPublicPackages leaves out a subpath pattern, which names no one module', () => {
  const manifests = [
    {
      folder: '/repo/modules/lantern',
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
      folder: '/repo/modules/lantern',
      entries: ['@pepys/lantern'],
    },
  ]);
});

test('#collectPublicPackages gives a package with one export its name as the import path', () => {
  const manifests = [
    {
      folder: '/repo/modules/lantern',
      manifest: { name: '@pepys/lantern', version: '2.1.0', exports: './src/index.ts' },
    },
  ];

  expect(collectPublicPackages(manifests)).toStrictEqual([
    {
      name: '@pepys/lantern',
      version: '2.1.0',
      folder: '/repo/modules/lantern',
      entries: ['@pepys/lantern'],
    },
  ]);
});

test('#collectPublicPackages throws on a public package with no version', () => {
  const manifests = [
    {
      folder: '/repo/modules/lantern',
      manifest: { name: '@pepys/lantern', exports: './src/index.ts' },
    },
  ];

  expect(() => collectPublicPackages(manifests)).toThrowWithMessage(
    Error,
    /lacks a name or a version/u,
  );
});

test('#readPublicPackages finds public packages in each workspace folder, in folder-name order', async () => {
  const ctx = await setupTest();

  await ctx.writeManifest('testing/wick', {
    name: '@pepys/wick',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('libs/lamp', {
    name: '@pepys/lamp',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('apps/beacon', {
    name: '@pepys/beacon',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('adapters/flint', {
    name: '@pepys/flint',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('modules/oil', {
    name: '@pepys/oil',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('services/harbour', {
    name: '@pepys/harbour',
    version: '1.0.0',
    exports: './a.ts',
  });

  await ctx.writeManifest('libs/shade', { name: '@pepys/shade', private: true });
  await ctx.makeFolder('services/engine');

  const packages = await readPublicPackages(ctx.root);

  expect(packages.map((pkg) => pkg.name)).toStrictEqual([
    '@pepys/beacon',
    '@pepys/flint',
    '@pepys/harbour',
    '@pepys/lamp',
    '@pepys/oil',
    '@pepys/wick',
  ]);
});

test('#readPublicPackages lists the telemetry forwarder as a public package', async () => {
  const packages = await readPublicPackages(join(import.meta.dir, '..', '..'));

  const names = packages.map((pkg) => pkg.name);

  expect(names).toContain('@pepys/telemetry-forwarder');
});

test('#readPublicPackages lists the Turso store package under its new name only', async () => {
  const ctx = await setupTest();
  const packages = await readPublicPackages(ctx.repoRoot);

  const tursoNames = packages
    .map((pkg) => pkg.name)
    .filter((name) => name === '@pepys/store-turso' || name === '@pepys/kysely-turso');

  expect(tursoNames).toStrictEqual(['@pepys/store-turso']);
});

test('#readPublicPackages leaves the forwarder bin out of the telemetry plug-in', async () => {
  const folder = join(import.meta.dir, '..', '..', 'modules', 'source-telemetry');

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
