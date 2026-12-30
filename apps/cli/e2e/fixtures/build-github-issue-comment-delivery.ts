import type { GithubDelivery } from './build-github-delivery.ts';
import { buildRepositoryFields } from './build-repository-fields.ts';

interface IssueCommentDeliveryParameters {
  deliveryID: string;

  // the number of the pull request or issue the comment is on
  number: number;
  isOnPullRequest: boolean;
  createdAt: string;
}

// The body of one `issue_comment` delivery: a comment by user 5502 in the conversation of a pull
// request or an issue of Acme/Harbour. Its GitHub ID follows from the number. As at GitHub, the
// `issue` object holds no ID of the pull request.
export function buildGithubIssueCommentDelivery(
  parameters: IssueCommentDeliveryParameters,
): GithubDelivery {
  const commentID = 4_100_000 + parameters.number;
  const page = parameters.isOnPullRequest ? 'pull' : 'issues';

  const body = JSON.stringify({
    action: 'created',
    issue: {
      id: 2_100_000 + parameters.number,
      number: parameters.number,
      ...(parameters.isOnPullRequest ? { pull_request: {} } : {}),
    },
    comment: {
      id: commentID,
      body: 'Sounded it twice.',
      html_url: `https://github.example/Acme/Harbour/${page}/${parameters.number}#issuecomment-${commentID}`,
      user: { id: 5502 },
      created_at: parameters.createdAt,
      updated_at: parameters.createdAt,
    },
    repository: buildRepositoryFields(),
    sender: { id: 5502 },
  });

  return { deliveryID: parameters.deliveryID, event: 'issue_comment', body };
}
