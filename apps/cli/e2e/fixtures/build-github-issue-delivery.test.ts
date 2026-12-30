import { expect, test } from 'bun:test';
import { buildGithubIssueDelivery } from './build-github-issue-delivery.ts';

test('it builds an open issue with the number and title', () => {
  const delivery = buildGithubIssueDelivery({
    deliveryID: 'd-4',
    number: 7,
    title: 'Reset the north buoy',
    updatedAt: '2026-10-02T09:00:00Z',
  });

  const body: unknown = JSON.parse(delivery.body);

  expect(body).toMatchObject({
    action: 'opened',
    issue: {
      id: 2_100_007,
      number: 7,
      title: 'Reset the north buoy',
      html_url: 'https://github.example/Acme/Harbour/issues/7',
    },
    repository: { id: 902 },
  });
});
