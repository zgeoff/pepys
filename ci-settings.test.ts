import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { z } from 'zod';
import { collectCiSettingsProblems } from './scripts/ci-settings/collect-ci-settings-problems.ts';

async function setupTest() {
  const ciText = await Bun.file(join(import.meta.dir, '.github/ci.yml')).text();
  const mainText = await Bun.file(join(import.meta.dir, '.github/workflows/main.yml')).text();
  const manifestJSON: unknown = await Bun.file(join(import.meta.dir, 'package.json')).json();

  const manifest = z.object({ scripts: z.record(z.string(), z.string()) }).parse(manifestJSON);

  return {
    scriptNames: Object.keys(manifest.scripts),
    collectProblems: (packageScripts: readonly string[]) =>
      collectCiSettingsProblems({
        settings: Bun.YAML.parse(ciText),
        packageScripts,
        mainWorkflow: Bun.YAML.parse(mainText),
      }),
  };
}

// CI reads ci.yml and main.yml alone, so a drift between them and package.json shows up in a run,
// not in a local check.
test('it keeps ci.yml and main.yml in line with package.json and each other', async () => {
  const ctx = await setupTest();

  expect(ctx.scriptNames.length).toBeGreaterThan(0);
  expect(ctx.collectProblems(ctx.scriptNames)).toStrictEqual([]);
});

test('it fails when ci.yml lists a script that package.json lacks', async () => {
  const ctx = await setupTest();

  const withoutTest = ctx.scriptNames.filter((name) => name !== 'test');

  expect(ctx.collectProblems(withoutTest)).toContain(
    '.github/ci.yml lists the script test, which package.json lacks',
  );
});
