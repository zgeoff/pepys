import { match } from 'ts-pattern';
import { buildGithubDelivery } from '../../apps/cli/e2e/fixtures/build-github-delivery.ts';
import type { GithubDelivery } from '../../apps/cli/e2e/fixtures/build-github-delivery.ts';
import { buildGithubIssueCommentDelivery } from '../../apps/cli/e2e/fixtures/build-github-issue-comment-delivery.ts';
import { buildGithubIssueDelivery } from '../../apps/cli/e2e/fixtures/build-github-issue-delivery.ts';
import { buildGithubReleaseDelivery } from '../../apps/cli/e2e/fixtures/build-github-release-delivery.ts';
import { buildGithubReviewCommentDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-comment-delivery.ts';
import { buildGithubReviewDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-delivery.ts';
import { buildGithubReviewThreadDelivery } from '../../apps/cli/e2e/fixtures/build-github-review-thread-delivery.ts';
import { buildGithubWorkflowRunDelivery } from '../../apps/cli/e2e/fixtures/build-github-workflow-run-delivery.ts';

export interface WebhookInput {
  event:
    | 'opened'
    | 'reviewed'
    | 'merged'
    | 'released'
    | 'ran'
    | 'filed'
    | 'commented'
    | 'discussed'
    | 'annotated'
    | 'resolved';
  number?: number | undefined;
  title?: string | undefined;
  tag?: string | undefined;
  conclusion?: string | undefined;
  branch?: string | undefined;
  at: string;
  count: number;
}

type Built = { ok: true; deliveries: GithubDelivery[] } | { ok: false; message: string };

// The deliveries of one `send-webhook`: `count` pull requests from `number` up for `opened`, and one
// delivery for each other event. For `ran`, `number` is the run number. Each delivery ID follows from the event, so the same send run twice
// sends the same deliveries, and ingest stores each body once.
export function buildWebhookDeliveries(input: WebhookInput): Built {
  if (input.count > 1 && input.event !== 'opened') {
    return { ok: false, message: '--count sends many pull requests, so it takes --event opened' };
  }

  return match(input.event)
    .with('ran', () =>
      input.number === undefined || input.conclusion === undefined
        ? { ok: false as const, message: '--event ran needs --number and --conclusion' }
        : {
            ok: true as const,
            deliveries: [
              buildGithubWorkflowRunDelivery({
                deliveryID: `verify-ran-${input.number}-${input.at}`,
                runNumber: input.number,
                conclusion: input.conclusion,
                completedAt: input.at,
                ...(input.branch === undefined ? {} : { branch: input.branch }),
              }),
            ],
          },
    )
    .with('released', () =>
      input.tag === undefined
        ? { ok: false as const, message: '--event released needs --tag' }
        : {
            ok: true as const,
            deliveries: [
              buildGithubReleaseDelivery({
                deliveryID: `verify-released-${input.tag}-${input.at}`,
                tag: input.tag,
                publishedAt: input.at,
              }),
            ],
          },
    )
    .with('reviewed', () =>
      input.number === undefined
        ? { ok: false as const, message: '--event reviewed needs --number' }
        : {
            ok: true as const,
            deliveries: [
              buildGithubReviewDelivery({
                deliveryID: `verify-reviewed-${input.number}-${input.at}`,
                number: input.number,
                submittedAt: input.at,
              }),
            ],
          },
    )
    .with('commented', 'discussed', 'annotated', 'resolved', (event) =>
      input.number === undefined
        ? { ok: false as const, message: `--event ${event} needs --number` }
        : {
            ok: true as const,
            deliveries: [buildConversationDelivery(event, input.number, input.at)],
          },
    )
    .with('filed', () =>
      input.number === undefined || input.title === undefined
        ? { ok: false as const, message: '--event filed needs --number and --title' }
        : {
            ok: true as const,
            deliveries: [
              buildGithubIssueDelivery({
                deliveryID: `verify-filed-${input.number}-${input.at}`,
                number: input.number,
                title: input.title,
                updatedAt: input.at,
              }),
            ],
          },
    )
    .with('opened', 'merged', (event) =>
      input.number === undefined || input.title === undefined
        ? { ok: false as const, message: `--event ${event} needs --number and --title` }
        : {
            ok: true as const,
            deliveries: buildPullRequestDeliveries(event, {
              number: input.number,
              title: input.title,
              at: input.at,
              count: input.count,
            }),
          },
    )
    .exhaustive();
}

// A comment in the conversation of a pull request or an issue, a comment on a pull request's line,
// or the resolution of that line comment's thread.
function buildConversationDelivery(
  event: 'annotated' | 'commented' | 'discussed' | 'resolved',
  number: number,
  at: string,
): GithubDelivery {
  const deliveryID = `verify-${event}-${number}-${at}`;

  return match(event)
    .with('commented', () =>
      buildGithubIssueCommentDelivery({
        deliveryID,
        number,
        isOnPullRequest: true,
        createdAt: at,
      }),
    )
    .with('discussed', () =>
      buildGithubIssueCommentDelivery({
        deliveryID,
        number,
        isOnPullRequest: false,
        createdAt: at,
      }),
    )
    .with('annotated', () =>
      buildGithubReviewCommentDelivery({ deliveryID, number, createdAt: at }),
    )
    .with('resolved', () => buildGithubReviewThreadDelivery({ deliveryID, number, resolvedAt: at }))
    .exhaustive();
}

interface PullRequestRange {
  number: number;
  title: string;
  at: string;
  count: number;
}

function buildPullRequestDeliveries(
  event: 'opened' | 'merged',
  input: PullRequestRange,
): GithubDelivery[] {
  return Array.from({ length: input.count }, (_, index) => {
    const number = input.number + index;
    const title = input.count === 1 ? input.title : `${input.title} ${number}`;

    return buildGithubDelivery({
      deliveryID: `verify-${event}-${number}-${input.at}`,
      action: event === 'opened' ? 'opened' : 'closed',
      title,
      updatedAt: input.at,
      number,
      ...(event === 'merged' ? { mergedAt: input.at } : {}),
    });
  });
}
