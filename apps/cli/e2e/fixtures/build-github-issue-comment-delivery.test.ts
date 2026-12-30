import { expect, test } from 'bun:test';
import { buildGithubIssueCommentDelivery } from './build-github-issue-comment-delivery.ts';

test.each([
  {
    parent: 'a pull request',
    isOnPullRequest: true,
    url: 'https://github.example/Acme/Harbour/pull/31#issuecomment-4100031',
    issue: { id: 2_100_031, number: 31, pull_request: {} },
  },
  {
    parent: 'an issue',
    isOnPullRequest: false,
    url: 'https://github.example/Acme/Harbour/issues/31#issuecomment-4100031',
    issue: { id: 2_100_031, number: 31 },
  },
])('it builds a comment on $parent', (row) => {
  const delivery = buildGithubIssueCommentDelivery({
    deliveryID: 'd-5',
    number: 31,
    isOnPullRequest: row.isOnPullRequest,
    createdAt: '2026-10-02T09:00:00Z',
  });

  const body: unknown = JSON.parse(delivery.body);

  expect(body).toMatchObject({ comment: { id: 4_100_031, html_url: row.url } });
  expect(body).toHaveProperty('issue', row.issue);
});
