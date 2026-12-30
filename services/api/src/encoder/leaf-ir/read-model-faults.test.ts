import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readModelFaults } from './read-model-faults.ts';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'pepys-faults-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return { folder };
}

test('it names a missing file and a file with another SHA-256', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.folder, 'graph'), 'a swapped graph');

  const sha256 = new Bun.CryptoHasher('sha256').update('a swapped graph').digest('hex');

  const faults = await readModelFaults(ctx.folder, [
    { name: 'graph', url: 'https://models.example/graph', sha256: 'ab' },
    { name: 'weights', url: 'https://models.example/weights', sha256: 'cd' },
  ]);

  expect(faults).toStrictEqual([`graph has SHA-256 ${sha256}, not ab`, 'weights is missing']);
});

test('it finds no fault in a file with its SHA-256', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.folder, 'graph'), 'a model graph');

  const sha256 = new Bun.CryptoHasher('sha256').update('a model graph').digest('hex');

  const faults = await readModelFaults(ctx.folder, [
    { name: 'graph', url: 'https://models.example/graph', sha256 },
  ]);

  expect(faults).toStrictEqual([]);
});
