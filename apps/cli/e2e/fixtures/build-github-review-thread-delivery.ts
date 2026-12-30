import type { GithubDelivery } from './build-github-delivery.ts';
import { buildPullRequestFields } from './build-pull-request-fields.ts';
import { buildRepositoryFields } from './build-repository-fields.ts';
import { buildReviewCommentFields } from './build-review-comment-fields.ts';

interface ReviewThreadDeliveryParameters {
  deliveryID: string;
  number: number;
  resolvedAt: string;
}

// The body of one `pull_request_review_thread` delivery: user 4401 resolves the thread that the
// review comment delivery of the same pull request number starts.
export function buildGithubReviewThreadDelivery(
  parameters: ReviewThreadDeliveryParameters,
): GithubDelivery {
  const body = JSON.stringify({
    action: 'resolved',
    updated_at: parameters.resolvedAt,
    thread: { comments: [buildReviewCommentFields(parameters.number, parameters.resolvedAt)] },
    pull_request: buildPullRequestFields(parameters.number, parameters.resolvedAt),
    repository: buildRepositoryFields(),
    sender: { id: 4401 },
  });

  return { deliveryID: parameters.deliveryID, event: 'pull_request_review_thread', body };
}
