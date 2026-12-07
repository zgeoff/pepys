import { corePaths } from './core-paths.ts';

// Globs are root-relative, as `git ls-files` prints them, and match with Bun.Glob. Name each
// package here, in `corePaths` or in `ignoredPaths`, never with a glob over every package: a new
// package stays unmapped, and the gate fails on it, until you place it.

// a pull request's opened and merged webhooks, from the fixture that signs them to the consumer
// that stores the pull request
const githubWebhooks = [
  'packages/cli/e2e/fixtures/{build-github-delivery,build-pull-request-fields,write-github-delivery}.ts',
  'packages/source-github/src/{github-plugin,github-pull-request-consumer,github-pull-request-schema-path,github-settings,github-source,index}.ts',
  'packages/source-github/src/consumers/github-pull-request.consumer.ts',
  'packages/source-github/src/generated/github-pull-request*',
  'packages/source-github/src/ingest/**',
  'packages/source-github/src/utils/find-field.ts',

  // the families that the source loads and no journey sends
  'packages/source-github/src/families/{build-family-types,issue-comment-family,issue-family,pull-request-family,repository-family,review-comment-family,review-thread-family,workflow-run-family}.ts',
] as const;

// a release's webhook, and the delivery query, which reads a merged pull request's release and
// deploy
const githubDelivery = [
  'packages/cli/e2e/fixtures/build-github-release-delivery.ts',
  'packages/source-github/src/queries/**',
  'packages/source-github/src/github-{deploy,ref,release}-consumer.ts',
  'packages/source-github/src/consumers/github-{deploy,ref,release}.consumer.ts',
  'packages/source-github/src/generated/github-{deploy,ref,release}*',
  'packages/source-github/src/families/{deployment,ref,release}-family.ts',
  'packages/source-github/src/utils/deploy-signals.ts',
] as const;

// an OpenTelemetry export, which ingest takes only from a sender with a signed identity
const telemetry = [
  'packages/source-telemetry/**',
  'packages/ingest/src/sender-proof/imp-identity/**',
] as const;

const logbookPlugin = 'packages/cli/e2e/fixtures/logbook-plugin/src/{index,logbook-plugin}.ts';

// The globs each feature owns, before the smoke journeys take the core paths and every other
// feature's globs too. A glob that two features share sits in both.
const ownPaths = {
  'pull-request-delivery': [
    ...githubWebhooks,
    ...githubDelivery,
    'packages/cli/e2e/fixtures/build-github-review-delivery.ts',
    'packages/source-github/src/families/pull-request-review-family.ts',
  ],
  'session-model-requests': telemetry,
  'entity-neighbourhood': [
    ...githubWebhooks,
    'packages/api/src/queries/{get-entity,neighbourhood}/**',
    logbookPlugin,
    'packages/cli/e2e/fixtures/logbook-plugin/src/{consumers,generated}/**',
    'packages/cli/e2e/fixtures/logbook-plugin/src/{logbook-source,logbook-voyage-consumer,voyage-family}.ts',
  ],
  'host-restart-recovery': githubWebhooks,
  'mcp-queries': [
    ...githubWebhooks,
    ...githubDelivery,
    ...telemetry,

    // the OAuth server in front of /mcp
    'packages/api/src/oauth/**',

    // `mcp tools` lists the logbook plug-in's query
    logbookPlugin,
    'packages/cli/e2e/fixtures/logbook-plugin/src/harbour-voyages-query.ts',
  ],
} as const satisfies Record<string, readonly string[]>;

export type FeatureName = keyof typeof ownPaths;

// The verify tool: its CLI, commands, registry, path map and targets, and its doctor. They drive
// and read the app and never shape it, so the first smoke journey alone checks a change to them.
// The files of the `local` app that start the host and the stack are core paths.
const verifyToolPaths = [
  'scripts/verify/*.ts',
  'scripts/verify/doctor/**',

  // the `local` app's readers: the SQLite driver of `db query`
  'scripts/verify/local/{pick-store-read,run-store-sqlite}.ts',
] as const;

// The journeys that run for a change to the core paths or to any feature's files: a webhook's whole
// path through ingest, the host and a read, and a host that stops and starts again. The first one
// also checks the verify tool.
export const smokeFeatures = [
  'pull-request-delivery',
  'host-restart-recovery',
] as const satisfies readonly FeatureName[];

const [firstSmokeFeature] = smokeFeatures;
const everyOwnPath = Object.values(ownPaths).flat();

export const featurePaths = {
  'pull-request-delivery': buildFeaturePaths('pull-request-delivery'),
  'session-model-requests': buildFeaturePaths('session-model-requests'),
  'entity-neighbourhood': buildFeaturePaths('entity-neighbourhood'),
  'host-restart-recovery': buildFeaturePaths('host-restart-recovery'),
  'mcp-queries': buildFeaturePaths('mcp-queries'),
} as const satisfies Record<FeatureName, readonly string[]>;

function buildFeaturePaths(name: FeatureName): string[] {
  if (name === firstSmokeFeature) {
    return [...new Set([...corePaths, ...everyOwnPath, ...verifyToolPaths])];
  }

  if (smokeFeatures.some((smokeName) => smokeName === name)) {
    return [...new Set([...corePaths, ...everyOwnPath])];
  }

  return [...ownPaths[name]];
}

// The package folders that a glob names in its package segment: `packages/fir/**` names `fir`, and
// `packages/{fir,spruce}/**` names both. An alternative with a wildcard, such as `f*`, names none.
function getNamedPackages(glob: string): string[] {
  const [folder, segment] = glob.split('/');

  if (folder !== 'packages' || segment === undefined) {
    return [];
  }

  const group = /^\{(?<names>[^{}]*)\}$/u.exec(segment)?.groups?.['names'];
  const alternatives = group === undefined ? [segment] : group.split(',');

  return alternatives.filter((alternative) => /^[\w.-]+$/u.test(alternative));
}

// Names each folder under `packages/` that no list places. A glob places a package only when its
// folder part spells out the package's name, as `packages/fir/**` does, and it matches one of the
// package's files: `**/test-utils/**` and `packages/f*/**` never place one.
export function getUnplacedPackages(
  trackedFiles: readonly string[],
  placedGlobs: readonly string[] = [
    ...corePaths,
    ...everyOwnPath,
    ...verifyToolPaths,
    ...ignoredPaths,
  ],
): string[] {
  const names = new Set(
    trackedFiles.flatMap((path) => {
      const [folder, name] = path.split('/');

      return folder === 'packages' && name !== undefined ? [name] : [];
    }),
  );

  return [...names].filter((name) => {
    const prefix = `packages/${name}/`;

    const globs = placedGlobs
      .filter((glob) => getNamedPackages(glob).includes(name))
      .map((glob) => new Bun.Glob(glob));

    return !trackedFiles.some(
      (path) => path.startsWith(prefix) && globs.some((glob) => glob.match(path)),
    );
  });
}

// A path that one of these globs matches counts as no change, even where a feature's glob matches it
// too, so the gate skips it. Add a glob only for files that no journey runs. Name each package's
// `package.json` one by one, never `**/package.json`, so a new package's manifest stays unmapped.
export const ignoredPaths = [
  // 1. No runtime effect: prose and tests. Never `**/*.md`: a package may read markdown at run time.
  'docs/**',
  '**/README.md',

  'AGENTS.md',
  'CLAUDE.md',
  'LICENSE',
  '**/*.test.ts',
  'packages/cli/e2e/*.ts',
  'packages/ingest/e2e/**',
  'research/{host-throughput,source-retention}/**',

  // 2. Build, lint, CI and editor wiring, which Bun never reads when it runs the source.
  '**/tsconfig*.json',
  'bunfig.toml',
  'rig.config.ts',
  'knip.json',
  '.oxlintrc.json',
  '.oxfmtrc.json',
  '.formatignore',
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  '.gitleaks.toml',
  'commitlint.config.js',
  'lefthook.yml',
  'audit-ignores.json',
  'socket.yml',
  'review.json',
  'renovate.json',
  'deny.toml',
  'rustfmt.toml',
  '.config/**',
  '.agents/**',
  '.claude/**',
  '.codex/**',
  '.github/**',

  // the repo scripts other than the verify CLI
  'scripts/{e2e,outside-install,release,test-leftovers,test-utils,utils,verify-gate}/**',
  'scripts/*.{ts,sh}',

  // 3. The files that Renovate and release-please change: each package's version and the catalog,
  //    the lock files, the toolchain pins, the release manifest and the changelog. A dependency
  //    bump merges on green CI, and a release pull request changes only versions and the changelog.
  'package.json',
  'packages/{api,cli,contract,enrichment,ingest,kit,kysely-turso,mock-network,schema,source-github,source-telemetry,testing}/package.json',
  'packages/cli/e2e/fixtures/logbook-plugin/package.json',
  'bun.lock',
  '.bun-version',
  '.release-please-manifest.json',
  'release-please-config.json',
  'CHANGELOG.md',
  'Cargo.toml',
  'Cargo.lock',
  'rust-toolchain.toml',

  // 4. Code that no journey runs: `pepys start` and the entries that the `local` app replaces, and
  //    enrichment, which no package imports.
  'packages/cli/src/index.ts',
  'packages/cli/src/start/**',
  'packages/source-github/src/{api/serve-api,ingest/serve-ingest}.ts',
  'packages/enrichment/**',

  // the telemetry forwarder, which runs on a machine outside the app and posts to ingest
  'packages/source-telemetry/src/forwarder/**',
  'packages/source-telemetry/src/forwarder-bin.ts',

  // 5. Test doubles: helpers and the host's test modules, the stub deployment's dock plug-in, and
  //    the tests' mock network.
  'packages/{api,cli,ingest,kit,source-github,source-telemetry,testing}/src/**/test-utils/**',
  'crates/host/src/{e2e,test_utils,blob_store/fixtures,fact_log/fixtures}.rs',
  'crates/host/src/{e2e,test_utils}/**',
  'packages/testing/src/dock/**',
  'packages/testing/src/*.ts',
  'packages/testing/src/{consumer-entries,fact-index,fact-log,fact-mode,links,memory-store-reader,operations,orders,rows,scope-replace,store-database,test-store,test-utils,utils}/**',
  'packages/mock-network/**',
] as const;
