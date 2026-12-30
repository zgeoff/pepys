import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLeafEncoder } from './start-leaf-encoder.ts';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'pepys-leaf-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return { folder };
}

test('it refuses a wrong model file and names the command that fetches the right one', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.folder, 'tokenizer.json'), '{}');

  const started = await startLeafEncoder(ctx.folder);

  expect(started).toStrictEqual({
    ok: false,
    failure: expect.stringMatching(/tokenizer\.json has SHA-256 .*run `pepys search-model /su),
  });
});
