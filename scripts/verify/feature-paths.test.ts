import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { collectFeatureScopes, isGlobMatch } from '@wringer/core';
import { z } from 'zod';
import { createVerifyRegistry } from './create-verify-registry.ts';
import { getUnplacedPackages, ignoredPaths, smokeFeatures } from './feature-paths.ts';

async function setupTest() {
  const gateSchema = z.object({ match: z.string(), skills: z.array(z.string()) });
  const rootDir = join(import.meta.dir, '..', '..');
  const rulesPath = join(rootDir, '.claude', 'skill-gate.json');

  const rulesJSON: unknown = await Bun.file(rulesPath).json();

  const rules = z.object({ gates: z.array(gateSchema) }).parse(rulesJSON);
  const registry = createVerifyRegistry();
  const scopes = collectFeatureScopes(registry);

  const trackedText = await Bun.$`git ls-files`.cwd(rootDir).text();

  return {
    rules,
    featureNames: registry.features.map((feature) => feature.name),

    // the features in registry order that own a path, and the smoke features, which hold every path
    withSmoke: (owners: readonly string[]) =>
      registry.features
        .map((feature) => feature.name)
        .filter(
          (name) => owners.includes(name) || smokeFeatures.some((smokeName) => smokeName === name),
        ),
    trackedPaths: trackedText.trim().split('\n'),
    isIgnored: (path: string) => isGlobMatch(path, registry.ignore),
    collectFlagged: (path: string) =>
      isGlobMatch(path, registry.ignore)
        ? []
        : scopes.filter((scope) => isGlobMatch(path, scope.globs)).map((scope) => scope.name),
  };
}

test('it asks for the verify skill before an edit to each file that a feature or shared path holds', async () => {
  const ctx = await setupTest();

  const verifyGlobs = ctx.rules.gates
    .filter((gate) => gate.skills.includes('verify'))
    .map((gate) => gate.match);

  const mapped = ctx.trackedPaths.filter((path) => ctx.collectFlagged(path).length > 0);

  expect(mapped.filter((path) => !isGlobMatch(path, verifyGlobs))).toStrictEqual([]);
});

test.each([
  {
    path: 'packages/source-github/src/families/pull-request-review-family.ts',
    flagged: ['pull-request-delivery'],
  },
  {
    path: 'packages/cli/e2e/fixtures/build-github-review-delivery.ts',
    flagged: ['pull-request-delivery'],
  },
  {
    path: 'packages/source-github/src/queries/select-pull-request-delivery.ts',
    flagged: ['pull-request-delivery', 'mcp-queries'],
  },
  {
    path: 'packages/source-github/src/consumers/github-release.consumer.ts',
    flagged: ['pull-request-delivery', 'mcp-queries'],
  },
  {
    path: 'packages/source-telemetry/src/otlp/parse-logs-export.ts',
    flagged: ['session-model-requests', 'mcp-queries'],
  },
  {
    path: 'packages/source-telemetry/src/consumers/telemetry-model-request.consumer.ts',
    flagged: ['session-model-requests', 'mcp-queries'],
  },
  {
    path: 'packages/ingest/src/sender-proof/imp-identity/read-imp-identity-sender-proof.ts',
    flagged: ['session-model-requests', 'mcp-queries'],
  },
  {
    path: 'packages/api/src/queries/neighbourhood/walk-neighbourhood.ts',
    flagged: ['entity-neighbourhood'],
  },
  {
    path: 'packages/api/src/queries/get-entity/read-entity.ts',
    flagged: ['entity-neighbourhood'],
  },
  {
    path: 'packages/cli/e2e/fixtures/logbook-plugin/src/logbook-voyage-consumer.ts',
    flagged: ['entity-neighbourhood'],
  },
  {
    path: 'packages/cli/e2e/fixtures/logbook-plugin/src/harbour-voyages-query.ts',
    flagged: ['mcp-queries'],
  },
  {
    path: 'packages/api/src/oauth/http/start-mcp-http-server.ts',
    flagged: ['mcp-queries'],
  },
  {
    path: 'packages/source-github/src/ingest/read-github-delivery.ts',
    flagged: [
      'pull-request-delivery',
      'entity-neighbourhood',
      'host-restart-recovery',
      'mcp-queries',
    ],
  },
  {
    path: 'packages/source-github/src/consumers/github-pull-request.consumer.ts',
    flagged: [
      'pull-request-delivery',
      'entity-neighbourhood',
      'host-restart-recovery',
      'mcp-queries',
    ],
  },
])('it flags the features whose journey reaches $path, and the smoke features', async (row) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(row.path)).toStrictEqual(ctx.withSmoke(row.flagged));
});

test.each([
  'crates/host/src/main.rs',
  'stack/compose.yaml',
  'packages/kit/src/index.ts',
  'packages/schema/src/index.ts',
  'packages/ingest/src/serve/serve-ingest.ts',
  'packages/api/src/serve/serve-api.ts',
  'packages/api/src/app/create-router.ts',
  'packages/cli/src/build/compile-consumer.ts',
  'packages/cli/src/run-cli.ts',
  'packages/cli/e2e/fixtures/e2e-deployment.ts',
  'packages/cli/e2e/fixtures/start-e2e-stack.ts',
  'packages/testing/src/ledger/ledger-plugin.ts',
  'scripts/verify/local/run-local-stack.ts',
  'scripts/verify/local/create-local-mcp-client.ts',
])('it flags only the smoke features for a change to the core file %s', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual(ctx.withSmoke([]));
  expect(ctx.collectFlagged(path)).toStrictEqual([...smokeFeatures]);
});

test.each([
  'scripts/verify/create-verify-registry.ts',
  'scripts/verify/feature-paths.ts',
  'scripts/verify/core-paths.ts',
  'scripts/verify/verify.ts',
  'scripts/verify/doctor/check-api.ts',
  'scripts/verify/local/run-store-sqlite.ts',
  'scripts/verify/local/pick-store-read.ts',
])('it flags only the first smoke feature for a change to the verify tool at %s', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual([smokeFeatures[0]]);
});

test.each([
  'package.json',
  'packages/api/package.json',
  'packages/cli/e2e/fixtures/logbook-plugin/package.json',
  'bun.lock',
  '.bun-version',
  '.release-please-manifest.json',
  'release-please-config.json',
])(
  'it flags no feature for a change to %s, so a dependency bump needs no verdict',
  async (path) => {
    const ctx = await setupTest();

    expect(ctx.collectFlagged(path)).toStrictEqual([]);
  },
);

test('it leaves the manifest and the files of a new package unmapped', async () => {
  const ctx = await setupTest();

  expect(ctx.isIgnored('packages/new-thing/package.json')).toBeFalse();
  expect(ctx.collectFlagged('packages/new-thing/package.json')).toStrictEqual([]);
  expect(ctx.collectFlagged('packages/new-thing/src/index.ts')).toStrictEqual([]);
});

test.each([
  'packages/new-thing/src/test-utils/make-thing.ts',
  'research/new-spike/package.json',
  'research/new-spike/run.ts',
])('it does not ignore %s, so a new package or spike stays unmapped', async (path) => {
  const ctx = await setupTest();

  expect(ctx.isIgnored(path)).toBeFalse();
});

test('it places every package folder in a list', async () => {
  const ctx = await setupTest();

  expect(ctx.trackedPaths.some((path) => path.startsWith('packages/'))).toBeTrue();
  expect(getUnplacedPackages(ctx.trackedPaths)).toStrictEqual([]);
});

test('it finds a new package that holds only a manifest and a test helper', () => {
  expect(
    getUnplacedPackages([
      'packages/new-thing/package.json',
      'packages/new-thing/test-utils/make-thing.ts',
      'packages/kit/src/index.ts',
    ]),
  ).toStrictEqual(['new-thing']);
});

test('it places a package only when a glob spells out its name', () => {
  const files = ['packages/fir/package.json', 'packages/fir/src/run-thing.ts'];

  expect({
    named: getUnplacedPackages(files, ['packages/fir/**']),
    inBraceGroup: getUnplacedPackages(files, ['packages/{fir,spruce}/**']),
    unnamed: getUnplacedPackages(files, ['**/package.json']),
    wildcardPrefix: getUnplacedPackages(files, ['packages/{f*,spruce}/**']),
    wildcardAll: getUnplacedPackages(files, ['packages/*/**']),
  }).toStrictEqual({
    named: [],
    inBraceGroup: [],
    unnamed: ['fir'],
    wildcardPrefix: ['fir'],
    wildcardAll: ['fir'],
  });
});

test.each([
  'packages/source-github/src/api/serve-api.ts',
  'packages/source-github/src/ingest/serve-ingest.ts',
  'packages/testing/src/dock/dock-plugin.ts',
  'packages/api/src/test-utils/start-live-writer.ts',
  'packages/cli/src/start/run-start.ts',
  'crates/host/src/e2e.rs',
  'crates/host/src/test_utils/stub_s2.rs',
])('it flags no feature for %s, which no journey runs', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual([]);
});

test('it maps every tracked file to a feature or the ignore list', async () => {
  const ctx = await setupTest();

  expect(
    ctx.trackedPaths.filter(
      (path) => !ctx.isIgnored(path) && ctx.collectFlagged(path).length === 0,
    ),
  ).toStrictEqual([]);
});

test('it keeps no ignored glob that matches no tracked file', async () => {
  const ctx = await setupTest();

  const globs: string[] = [...ignoredPaths];

  // each pass expands the first brace group of every glob, so a glob with several groups expands fully
  for (let pass = 0; pass < 10; pass += 1) {
    globs.splice(
      0,
      globs.length,
      ...globs.flatMap((glob) => {
        const open = glob.indexOf('{');
        const close = glob.indexOf('}', open);

        return open === -1
          ? [glob]
          : glob
              .slice(open + 1, close)
              .split(',')
              .map((option) => glob.slice(0, open) + option + glob.slice(close + 1));
      }),
    );
  }

  expect(
    globs.filter((glob) => !ctx.trackedPaths.some((path) => isGlobMatch(path, [glob]))),
  ).toStrictEqual([]);
});

test('it leaves a package unplaced when a glob names its folder but matches none of its files', () => {
  expect(
    getUnplacedPackages(['packages/fir/src/run.ts'], ['packages/fir/src/missing.ts']),
  ).toStrictEqual(['fir']);
});

test('it places a package when a glob that names its folder matches one of its files', () => {
  expect(
    getUnplacedPackages(['packages/fir/src/run.ts'], ['packages/{fir,spruce}/src/*.ts']),
  ).toStrictEqual([]);
});
