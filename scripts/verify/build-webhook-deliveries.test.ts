import { expect, test } from 'bun:test';
import { buildGithubDelivery } from '../../apps/cli/e2e/fixtures/build-github-delivery.ts';
import { buildGithubIssueCommentDelivery } from '../../apps/cli/e2e/fixtures/build-github-issue-comment-delivery.ts';
import { buildGithubIssueDelivery } from '../../apps/cli/e2e/fixtures/build-github-issue-delivery.ts';
import { buildGithubReleaseDelivery } from '../../apps/cli/e2e/fixtures/build-github-release-delivery.ts';
import { buildGithubReviewCommentDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-comment-delivery.ts';
import { buildGithubReviewDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-delivery.ts';
import { buildGithubReviewThreadDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-thread-delivery.ts';
import { buildGithubWorkflowRunDelivery } from '../../apps/cli/e2e/fixtures/build-github-workflow-run-delivery.ts';
import { buildWebhookDeliveries } from './build-webhook-deliveries.ts';

test('it builds one opened pull request per count, numbered up from the first', () => {
  const built = buildWebhookDeliveries({
    event: 'opened',
    number: 40,
    title: 'Sound the channel',
    at: '2026-10-05T08:00:00Z',
    count: 2,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubDelivery({
        deliveryID: 'verify-opened-40-2026-10-05T08:00:00Z',
        action: 'opened',
        title: 'Sound the channel 40',
        updatedAt: '2026-10-05T08:00:00Z',
        number: 40,
      }),
      buildGithubDelivery({
        deliveryID: 'verify-opened-41-2026-10-05T08:00:00Z',
        action: 'opened',
        title: 'Sound the channel 41',
        updatedAt: '2026-10-05T08:00:00Z',
        number: 41,
      }),
    ],
  });
});

test('it keeps the title of a single opened pull request as given', () => {
  const built = buildWebhookDeliveries({
    event: 'opened',
    number: 31,
    title: 'Light the breakwater',
    at: '2026-10-02T08:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubDelivery({
        deliveryID: 'verify-opened-31-2026-10-02T08:00:00Z',
        action: 'opened',
        title: 'Light the breakwater',
        updatedAt: '2026-10-02T08:00:00Z',
        number: 31,
      }),
    ],
  });
});

test('it builds a merged pull request as a closed delivery with its merge time', () => {
  const built = buildWebhookDeliveries({
    event: 'merged',
    number: 31,
    title: 'Light the breakwater',
    at: '2026-10-02T11:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubDelivery({
        deliveryID: 'verify-merged-31-2026-10-02T11:00:00Z',
        action: 'closed',
        title: 'Light the breakwater',
        updatedAt: '2026-10-02T11:00:00Z',
        number: 31,
        mergedAt: '2026-10-02T11:00:00Z',
      }),
    ],
  });
});

test('it builds an approving review of the pull request with the number', () => {
  const built = buildWebhookDeliveries({
    event: 'reviewed',
    number: 31,
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubReviewDelivery({
        deliveryID: 'verify-reviewed-31-2026-10-02T09:00:00Z',
        number: 31,
        submittedAt: '2026-10-02T09:00:00Z',
      }),
    ],
  });
});

test('it builds a published release with the tag', () => {
  const built = buildWebhookDeliveries({
    event: 'released',
    tag: 'v2.1.0',
    at: '2026-10-03T08:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubReleaseDelivery({
        deliveryID: 'verify-released-v2.1.0-2026-10-03T08:00:00Z',
        tag: 'v2.1.0',
        publishedAt: '2026-10-03T08:00:00Z',
      }),
    ],
  });
});

test.each([
  {
    case: 'an opened pull request with no title',
    event: 'opened',
    number: 31,
    tag: undefined,
    count: 1,
  },
  {
    case: 'a review with no number',
    event: 'reviewed',
    number: undefined,
    tag: undefined,
    count: 1,
  },
  { case: 'a release with no tag', event: 'released', number: undefined, tag: undefined, count: 1 },
  { case: 'a count of reviews', event: 'reviewed', number: 31, tag: undefined, count: 2 },
] as const)('it refuses $case', (row) => {
  const built = buildWebhookDeliveries({
    event: row.event,
    number: row.number,
    tag: row.tag,
    at: '2026-10-02T09:00:00Z',
    count: row.count,
  });

  expect(built).toMatchObject({ ok: false });
});

test('it builds a finished workflow run with the run number and conclusion', () => {
  const built = buildWebhookDeliveries({
    event: 'ran',
    number: 31,
    conclusion: 'failure',
    at: '2026-10-04T08:09:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubWorkflowRunDelivery({
        deliveryID: 'verify-ran-31-2026-10-04T08:09:00Z',
        runNumber: 31,
        conclusion: 'failure',
        completedAt: '2026-10-04T08:09:00Z',
      }),
    ],
  });
});

test('it builds a finished workflow run on the branch it is given', () => {
  const built = buildWebhookDeliveries({
    event: 'ran',
    number: 32,
    conclusion: 'success',
    branch: 'fix-tides',
    at: '2026-10-04T08:19:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubWorkflowRunDelivery({
        deliveryID: 'verify-ran-32-2026-10-04T08:19:00Z',
        runNumber: 32,
        conclusion: 'success',
        completedAt: '2026-10-04T08:19:00Z',
        branch: 'fix-tides',
      }),
    ],
  });
});

test('it refuses a workflow run with no conclusion', () => {
  const built = buildWebhookDeliveries({
    event: 'ran',
    number: 31,
    at: '2026-10-04T08:09:00Z',
    count: 1,
  });

  expect(built).toMatchObject({ ok: false });
});

test('it builds a conversation comment on the pull request with the number', () => {
  const built = buildWebhookDeliveries({
    event: 'commented',
    number: 31,
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubIssueCommentDelivery({
        deliveryID: 'verify-commented-31-2026-10-02T09:00:00Z',
        number: 31,
        isOnPullRequest: true,
        createdAt: '2026-10-02T09:00:00Z',
      }),
    ],
  });
});

test('it builds a comment on a line of the pull request with the number', () => {
  const built = buildWebhookDeliveries({
    event: 'annotated',
    number: 31,
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubReviewCommentDelivery({
        deliveryID: 'verify-annotated-31-2026-10-02T09:00:00Z',
        number: 31,
        createdAt: '2026-10-02T09:00:00Z',
      }),
    ],
  });
});

test('it builds the resolution of the line thread of the pull request with the number', () => {
  const built = buildWebhookDeliveries({
    event: 'resolved',
    number: 31,
    at: '2026-10-02T10:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubReviewThreadDelivery({
        deliveryID: 'verify-resolved-31-2026-10-02T10:00:00Z',
        number: 31,
        resolvedAt: '2026-10-02T10:00:00Z',
      }),
    ],
  });
});

test('it builds an opened issue with the number and title', () => {
  const built = buildWebhookDeliveries({
    event: 'filed',
    number: 7,
    title: 'Reset the north buoy',
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubIssueDelivery({
        deliveryID: 'verify-filed-7-2026-10-02T09:00:00Z',
        number: 7,
        title: 'Reset the north buoy',
        updatedAt: '2026-10-02T09:00:00Z',
      }),
    ],
  });
});

test.each([
  { event: 'commented', number: undefined },
  { event: 'annotated', number: undefined },
  { event: 'resolved', number: undefined },
  { event: 'filed', number: 7 },
] as const)('it refuses $event with a missing number or title', (row) => {
  const built = buildWebhookDeliveries({
    event: row.event,
    number: row.number,
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toMatchObject({ ok: false });
});

test('it builds a conversation comment on the issue with the number', () => {
  const built = buildWebhookDeliveries({
    event: 'discussed',
    number: 21,
    at: '2026-10-02T09:00:00Z',
    count: 1,
  });

  expect(built).toStrictEqual({
    ok: true,
    deliveries: [
      buildGithubIssueCommentDelivery({
        deliveryID: 'verify-discussed-21-2026-10-02T09:00:00Z',
        number: 21,
        isOnPullRequest: false,
        createdAt: '2026-10-02T09:00:00Z',
      }),
    ],
  });
});
