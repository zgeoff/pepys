import type { GithubDelivery } from './build-github-delivery.ts';
import { buildRepositoryFields } from './build-repository-fields.ts';

interface IssueDeliveryParameters {
  deliveryID: string;
  number: number;
  title: string;
  updatedAt: string;
}

// The body of one `issues` delivery: an open issue of Acme/Harbour by user 5502. Its GitHub ID
// follows from its number.
export function buildGithubIssueDelivery(parameters: IssueDeliveryParameters): GithubDelivery {
  const body = JSON.stringify({
    action: 'opened',
    issue: {
      id: 2_100_000 + parameters.number,
      number: parameters.number,
      title: parameters.title,
      body: 'The buoy at the north end has drifted.',
      state: 'open',
      user: { id: 5502 },
      html_url: `https://github.example/Acme/Harbour/issues/${parameters.number}`,
      created_at: '2026-10-01T08:00:00Z',
      updated_at: parameters.updatedAt,
      closed_at: null,
    },
    repository: buildRepositoryFields(),
    sender: { id: 5502 },
  });

  return { deliveryID: parameters.deliveryID, event: 'issues', body };
}
