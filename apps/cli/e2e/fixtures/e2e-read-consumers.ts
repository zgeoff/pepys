import type { ConsumerDeclaration } from '@pepys/kit';
import { ledgerAccountConsumer } from '@pepys/ledger-plugin';
import {
  githubIssueCommentConsumer,
  githubIssueConsumer,
  githubPullRequestConsumer,
  githubPullRequestReviewConsumer,
  githubRepositoryConsumer,
  githubReviewCommentConsumer,
  githubReviewThreadConsumer,
  githubWorkflowStatusConsumer,
} from '@pepys/source-github';
import { telemetryModelRequestConsumer, telemetryTurnCostConsumer } from '@pepys/source-telemetry';
import { logbookVoyageConsumer } from 'logbook-plugin';

export interface ReadConsumer {
  consumer: ConsumerDeclaration;
  stream: string;
}

// Each consumer of the e2e deployment that a test reads, with the stream it reads. A run waits
// until each has applied the tail of its stream.
export const e2eReadConsumers: readonly ReadConsumer[] = [
  { consumer: githubPullRequestConsumer, stream: 'facts.github.pull_request' },
  { consumer: githubWorkflowStatusConsumer, stream: 'facts.github.workflow_run' },
  { consumer: githubRepositoryConsumer, stream: 'facts.github.repository' },
  { consumer: githubRepositoryConsumer, stream: 'facts.github.pull_request' },
  { consumer: githubIssueConsumer, stream: 'facts.github.issue' },
  { consumer: githubPullRequestReviewConsumer, stream: 'facts.github.pull_request_review' },
  { consumer: githubReviewCommentConsumer, stream: 'facts.github.review_comment' },
  { consumer: githubReviewThreadConsumer, stream: 'facts.github.review_comment' },
  { consumer: githubReviewThreadConsumer, stream: 'facts.github.review_thread' },
  { consumer: githubIssueCommentConsumer, stream: 'facts.github.pull_request' },
  { consumer: githubIssueCommentConsumer, stream: 'facts.github.issue_comment' },
  { consumer: logbookVoyageConsumer, stream: 'facts.logbook.voyage' },
  { consumer: telemetryModelRequestConsumer, stream: 'facts.telemetry.log_record' },
  { consumer: telemetryTurnCostConsumer, stream: 'facts.telemetry.log_record' },
  { consumer: ledgerAccountConsumer, stream: 'facts.ledger.account' },
];
