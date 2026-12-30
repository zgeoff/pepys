import { expect, test } from 'bun:test';
import { buildGithubReviewCommentDelivery } from './build-github-review-comment-delivery.ts';

test('it builds a review comment on the pull request with the number', () => {
  const delivery = buildGithubReviewCommentDelivery({
    deliveryID: 'd-6',
    number: 31,
    createdAt: '2026-10-02T09:00:00Z',
  });

  const body: unknown = JSON.parse(delivery.body);

  expect(body).toMatchObject({
    action: 'created',
    comment: { id: 5_100_031, path: 'charts/tides.md' },
    pull_request: { id: 1_874_433_040 },
    repository: { id: 902 },
  });
});
