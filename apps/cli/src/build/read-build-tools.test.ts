import { expect, onTestFinished, test } from 'bun:test';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { readBuildTools } from './read-build-tools.ts';

test('it points scriptc at the wasm32-wasi runtime pack of its own version', async () => {
  const tools = readBuildTools({});

  const scriptcText = await Bun.file(join(dirname(tools.scriptc), '../package.json')).text();

  const runtimePack: unknown = await Bun.file(
    join(tools.scriptcRuntimePack, 'runtime-pack.json'),
  ).json();

  const scriptcPackage = z.object({ version: z.string() }).parse(JSON.parse(scriptcText));

  expect(runtimePack).toMatchObject({
    target: { name: 'wasm32-wasi' },
    version: scriptcPackage.version,
  });
});

test('it reads the zig and wasm-tools paths from the environment it is given', () => {
  const tools = readBuildTools({
    PEPYS_ZIG_BIN: '/pinned/zig',
    PEPYS_WASM_TOOLS_BIN: '/pinned/wasm-tools',
  });

  expect(tools.zig).toBe('/pinned/zig');
  expect(tools.wasmTools).toBe('/pinned/wasm-tools');
});

test('it ignores the variables of the process when the environment it is given lacks them', () => {
  const original = process.env['PEPYS_ZIG_BIN'];

  process.env['PEPYS_ZIG_BIN'] = '/from/process';

  onTestFinished(() => {
    if (original === undefined) {
      delete process.env['PEPYS_ZIG_BIN'];
    } else {
      process.env['PEPYS_ZIG_BIN'] = original;
    }
  });

  const tools = readBuildTools({ PATH: '/nowhere' });

  expect(tools.zig).not.toBe('/from/process');
});
