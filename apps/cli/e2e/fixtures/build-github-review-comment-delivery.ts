import type { GithubDelivery } from './build-github-delivery.ts';
import { buildPullRequestFields } from './build-pull-request-fields.ts';
import { buildRepositoryFields } from './build-repository-fields.ts';
import { buildReviewCommentFields } from './build-review-comment-fields.ts';

interface ReviewCommentDeliveryParameters {
  deliveryID: string;
  number: number;
  createdAt: string;
}

// The body of one `pull_request_review_comment` delivery: a comment on a line of the invented pull
// request with the number.
export function buildGithubReviewCommentDelivery(
  parameters: ReviewCommentDeliveryParameters,
): GithubDelivery {
  const body = JSON.stringify({
    action: 'created',
    comment: buildReviewCommentFields(parameters.number, parameters.createdAt),
    pull_request: buildPullRequestFields(parameters.number, parameters.createdAt),
    repository: buildRepositoryFields(),
    sender: { id: 5502 },
  });

  return { deliveryID: parameters.deliveryID, event: 'pull_request_review_comment', body };
}
