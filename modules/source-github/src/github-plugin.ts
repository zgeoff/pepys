import { definePlugin } from '@pepys/kit';
import { githubSettings } from './github-settings.ts';
import { githubSource } from './github-source.ts';
import { githubWorkflowStatusConsumer } from './github-workflow-status-consumer.ts';
import { githubIssueCommentConsumer } from './issues/github-issue-comment-consumer.ts';
import { githubIssueConsumer } from './issues/github-issue-consumer.ts';
import { deliveryTool } from './queries/delivery-tool.ts';
import { githubDeliveryConsumers } from './queries/github-delivery-consumers.ts';
import { githubPresentations } from './queries/github-presentations.ts';
import { pullRequestDeliveryQuery } from './queries/pull-request-delivery-query.ts';
import { githubRepositoryConsumer } from './repositories/github-repository-consumer.ts';
import { githubPullRequestReviewConsumer } from './reviews/github-pull-request-review-consumer.ts';
import { githubReviewCommentConsumer } from './reviews/github-review-comment-consumer.ts';
import { githubReviewThreadConsumer } from './reviews/github-review-thread-consumer.ts';

// One plug-in for every deployment. A deployment that uses another tag pattern sets
// `settings.github.deployTagPattern` in its deployment file.
export const githubPlugin = definePlugin({
  name: 'github',
  settings: githubSettings,
  sources: [githubSource],
  consumers: [
    ...githubDeliveryConsumers,
    githubWorkflowStatusConsumer,
    githubRepositoryConsumer,
    githubIssueConsumer,
    githubPullRequestReviewConsumer,
    githubReviewCommentConsumer,
    githubReviewThreadConsumer,
    githubIssueCommentConsumer,
  ],
  presentations: githubPresentations,
  tools: [deliveryTool],
  queries: [pullRequestDeliveryQuery],
});
