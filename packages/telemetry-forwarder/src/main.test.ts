import { expect, test } from 'bun:test';
import { join } from 'node:path';

async function setupTest() {
  const folder = join(import.meta.dir, '..');

  const manifest: unknown = await Bun.file(join(folder, 'package.json')).json();

  return { folder, manifest };
}

test('it points the pepys-telemetry-forwarder bin at a file that exists', async () => {
  const ctx = await setupTest();

  expect(ctx.manifest).toMatchObject({ bin: { 'pepys-telemetry-forwarder': './src/main.ts' } });

  const exists = await Bun.file(join(ctx.folder, 'src', 'main.ts')).exists();

  expect(exists).toBe(true);
});
