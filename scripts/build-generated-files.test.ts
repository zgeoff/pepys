import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { buildGeneratedFiles } from './build-generated-files.ts';

test('it builds the files that are committed', async () => {
  const generated = buildGeneratedFiles();

  invariant(generated.ok);

  const committed = await Promise.all(
    generated.files.map(async (file) => ({
      path: file.path,
      content: await Bun.file(`${import.meta.dir}/../${file.path}`).text(),
    })),
  );

  expect(committed).toStrictEqual(generated.files);
});

test('it builds the same files on each call', () => {
  expect(buildGeneratedFiles()).toStrictEqual(buildGeneratedFiles());
});

test('it builds the files of the github, ledger, dock, telemetry and logbook consumers', () => {
  const generated = buildGeneratedFiles();

  invariant(generated.ok);

  expect(generated.files.map((file) => file.path)).toStrictEqual([
    'libs/schema/src/generated/kysely-db.ts',
    'modules/source-github/src/generated/github-pull-request-boundary.ts',
    'modules/source-github/src/generated/github-pull-request.sql',
    'modules/source-github/src/generated/github-release-boundary.ts',
    'modules/source-github/src/generated/github-release.sql',
    'modules/source-github/src/generated/github-ref-boundary.ts',
    'modules/source-github/src/generated/github-ref.sql',
    'modules/source-github/src/generated/github-deploy-boundary.ts',
    'modules/source-github/src/generated/github-deploy.sql',
    'modules/source-github/src/generated/github-workflow-status-boundary.ts',
    'modules/source-github/src/generated/github-workflow-status.sql',
    'modules/source-github/src/generated/github-repository-boundary.ts',
    'modules/source-github/src/generated/github-repository.sql',
    'modules/source-github/src/generated/github-issue-boundary.ts',
    'modules/source-github/src/generated/github-issue.sql',
    'modules/source-github/src/generated/github-pull-request-review-boundary.ts',
    'modules/source-github/src/generated/github-pull-request-review.sql',
    'modules/source-github/src/generated/github-review-comment-boundary.ts',
    'modules/source-github/src/generated/github-review-comment.sql',
    'modules/source-github/src/generated/github-review-thread-boundary.ts',
    'modules/source-github/src/generated/github-review-thread.sql',
    'modules/source-github/src/generated/github-issue-comment-boundary.ts',
    'modules/source-github/src/generated/github-issue-comment.sql',
    'testing/ledger-plugin/src/generated/ledger-account-boundary.ts',
    'testing/ledger-plugin/src/generated/ledger-account.sql',
    'testing/testing/src/dock/generated/dock-berth-boundary.ts',
    'testing/testing/src/dock/generated/dock-berth.sql',
    'modules/source-telemetry/src/generated/telemetry-model-request-boundary.ts',
    'modules/source-telemetry/src/generated/telemetry-model-request.sql',
    'modules/source-telemetry/src/generated/telemetry-turn-cost-boundary.ts',
    'modules/source-telemetry/src/generated/telemetry-turn-cost.sql',
    'apps/cli/e2e/fixtures/logbook-plugin/src/generated/logbook-voyage-boundary.ts',
    'apps/cli/e2e/fixtures/logbook-plugin/src/generated/logbook-voyage.sql',
  ]);
});
