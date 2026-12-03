import { expect, test } from 'bun:test';
import { collectCiSettingsProblems } from './collect-ci-settings-problems.ts';

function setupTest() {
  const pushOnly = "!cancelled() && github.event_name == 'push'";
  const slowTests: Record<string, string> = { e2e: 'always' };

  const input = {
    settings: { scripts: ['lint', 'test'], 'slow-tests': slowTests },
    packageScripts: ['lint', 'test', 'typecheck'],
    mainWorkflow: {
      jobs: {
        'pick-tests': { uses: 'zgeoff/tools/.github/workflows/pick-tests.yml@abc' },
        checks: { uses: 'zgeoff/tools/.github/workflows/checks.yml@abc' },
        e2e: {
          needs: ['pick-tests', 'checks'],
          if: "fromJSON(needs.pick-tests.outputs.runs)['e2e']",
        },
        release: {
          needs: ['pick-tests', 'checks', 'e2e'],
          if: pushOnly,
          uses: 'zgeoff/tools/.github/workflows/release-please.yml@abc',
        },
        publish: {
          needs: ['release'],
          if: pushOnly,
          uses: 'zgeoff/tools/.github/workflows/npm-publish.yml@abc',
        },
      },
    },
  };

  return { input, jobs: input.mainWorkflow.jobs };
}

test('it finds no problem in settings that agree', () => {
  const ctx = setupTest();

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([]);
});

test('it names a script that package.json lacks', () => {
  const ctx = setupTest();

  ctx.input.settings.scripts = ['lint', 'audit-all'];

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    '.github/ci.yml lists the script audit-all, which package.json lacks',
  ]);
});

test('it names a slow-test job that has no slow-tests entry', () => {
  const ctx = setupTest();

  ctx.input.settings['slow-tests'] = {};

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml job e2e is a slow test with no slow-tests entry',
  ]);
});

test('it names a slow-tests entry that no job runs', () => {
  const ctx = setupTest();

  ctx.input.settings['slow-tests']['images'] = 'always';

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    '.github/ci.yml has a slow-tests entry images that no main.yml job runs',
  ]);
});

test('it names a release job that does not run on a push only', () => {
  const ctx = setupTest();

  ctx.jobs.publish.if = '!cancelled()';

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml release job publish does not run on a push only',
  ]);
});

test('it names a release job that does not need every test job', () => {
  const ctx = setupTest();

  ctx.jobs.release.needs = ['pick-tests', 'checks'];

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml release job release does not need e2e',
    'main.yml release job publish does not need e2e',
  ]);
});

test.each([
  {
    title: 'a schedule alternative',
    condition: "github.event_name == 'push' || github.event_name == 'schedule'",
  },
  { title: 'a schedule comparison', condition: "github.event_name == 'schedule'" },
  { title: 'a negated push comparison', condition: "github.event_name != 'push'" },
  { title: 'no event comparison', condition: '!cancelled()' },
])('it names a release job whose condition holds $title', (row) => {
  const ctx = setupTest();

  ctx.jobs.release.if = row.condition;

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml release job release does not run on a push only',
  ]);
});

test('it does not count a test job that another test job waits for', () => {
  const ctx = setupTest();
  const jobs: Record<string, unknown> = ctx.jobs;

  jobs['pack'] = { needs: ['pick-tests', 'checks', 'e2e'] };
  ctx.jobs.release.needs = ['pick-tests', 'checks', 'pack'];

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml release job release does not need e2e',
    'main.yml release job publish does not need e2e',
  ]);
});

test('it names a job that runs on every event with no picker condition', () => {
  const ctx = setupTest();
  const jobs: Record<string, unknown> = ctx.jobs;

  jobs['image'] = { needs: ['pick-tests', 'checks'] };
  ctx.jobs.release.needs = ['pick-tests', 'checks', 'e2e', 'image'];

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([
    'main.yml job image has no picker condition, so it runs on every Main event; give it a slow-tests entry and a pick-tests condition',
  ]);
});

test('it counts a job that a release job reaches through another release job', () => {
  const ctx = setupTest();

  ctx.jobs.publish.needs = ['release', 'e2e'];

  expect(collectCiSettingsProblems(ctx.input)).toStrictEqual([]);
});
