import { expect, test } from 'bun:test';
import { buildReviewCommentFields } from './build-review-comment-fields.ts';

test('it builds a first comment whose IDs follow from the pull request number', () => {
  expect(buildReviewCommentFields(31, '2026-10-02T09:00:00Z')).toStrictEqual({
    id: 5_100_031,
    body: 'This depth looks shallow.',
    path: 'charts/tides.md',
    html_url: 'https://github.example/Acme/Harbour/pull/31#discussion_r5100031',
    pull_request_review_id: 3_100_031,
    user: { id: 5502 },
    created_at: '2026-10-02T09:00:00Z',
    updated_at: '2026-10-02T09:00:00Z',
  });
});
