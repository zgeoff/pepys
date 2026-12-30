import { expect, test } from 'bun:test';
import { buildGithubReviewThreadDelivery } from './build-github-review-thread-delivery.ts';

test('it builds the resolution of the thread on the pull request with the number', () => {
  const delivery = buildGithubReviewThreadDelivery({
    deliveryID: 'd-7',
    number: 31,
    resolvedAt: '2026-10-02T10:00:00Z',
  });

  const body: unknown = JSON.parse(delivery.body);

  expect(body).toMatchObject({
    action: 'resolved',
    updated_at: '2026-10-02T10:00:00Z',
    thread: { comments: [{ id: 5_100_031 }] },
    pull_request: { id: 1_874_433_040 },
  });
});
