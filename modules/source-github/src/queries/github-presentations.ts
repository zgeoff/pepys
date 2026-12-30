import { definePresentation } from '@pepys/kit';
import { z } from 'zod';
import { githubDeployConsumer } from '../github-deploy-consumer.ts';
import { githubPullRequestConsumer } from '../github-pull-request-consumer.ts';
import { githubReleaseConsumer } from '../github-release-consumer.ts';
import { githubWorkflowStatusConsumer } from '../github-workflow-status-consumer.ts';
import { githubIssueCommentConsumer } from '../issues/github-issue-comment-consumer.ts';
import { githubIssueConsumer } from '../issues/github-issue-consumer.ts';
import { githubRepositoryConsumer } from '../repositories/github-repository-consumer.ts';
import { githubPullRequestReviewConsumer } from '../reviews/github-pull-request-review-consumer.ts';
import { githubReviewCommentConsumer } from '../reviews/github-review-comment-consumer.ts';
import { githubReviewThreadConsumer } from '../reviews/github-review-thread-consumer.ts';

const payload = z.object({ body: z.string().nullable().optional() });

export const githubPresentations = [
  definePresentation({
    consumer: githubPullRequestConsumer,
    kind: 'github:pull_request',
    search: ['number', 'merge_commit_sha'],
    searchField: 'body',
    summary: (row) => ({
      number: row.number,
      state: row.state,
      draft: row.is_draft,
      merged: row.is_merged,
      openedAt: row.created_at,
      mergedAt: row.merged_at,
    }),
    fields: {
      body: {
        description: 'The pull request description at GitHub.',
        read: (row) => payload.safeParse(row.payload).data?.body ?? null,
      },
    },
  }),
  definePresentation({
    consumer: githubDeployConsumer,
    kind: 'github:deploy',
    search: ['environment', 'target'],
    summary: (row) => ({
      environment: row.environment,
      target: row.target,
      signal: row.signal,
      deployedAt: row.deployed_at,
    }),
    fields: {},
  }),
  definePresentation({
    consumer: githubReleaseConsumer,
    kind: 'github:release',
    search: ['tag_name', 'repository_full_name'],
    summary: (row) => ({
      repository: row.repository_full_name,
      tag: row.tag_name,
      draft: row.is_draft,
      prerelease: row.is_prerelease,
      publishedAt: row.published_at,
    }),
    fields: {},
  }),
  definePresentation({
    consumer: githubWorkflowStatusConsumer,
    kind: 'github:workflow_status',
    search: ['repository', 'workflow_path'],
    summary: (row) => ({
      repository: row.repository,
      workflow: row.workflow_path,
      event: row.event,
      state: row.state,
      completedAt: row.completed_at,
      failingSince: row.failing_since,
    }),
    fields: {},
  }),
  definePresentation({
    consumer: githubRepositoryConsumer,
    kind: 'github:repo',
    summary: (row) => ({
      fullName: row.full_name,
      private: row.is_private,
      archived: row.is_archived,
      defaultBranch: row.default_branch,
    }),
    fields: {},
  }),
  definePresentation({
    consumer: githubIssueConsumer,
    kind: 'github:issue',
    summary: (row) => ({
      number: row.number,
      state: row.state,
      openedAt: row.created_at,
      closedAt: row.closed_at,
    }),
    fields: {
      body: {
        description: 'The issue description at GitHub.',
        read: (row) => payload.safeParse(row.payload).data?.body ?? null,
      },
    },
  }),
  definePresentation({
    consumer: githubPullRequestReviewConsumer,
    kind: 'github:pull_request_review',
    summary: (row) => ({
      state: row.state,
      submittedAt: row.submitted_at,
      commit: row.commit_sha,
    }),
    fields: {
      body: {
        description: 'The text of the review at GitHub.',
        read: (row) => payload.safeParse(row.payload).data?.body ?? null,
      },
    },
  }),
  definePresentation({
    consumer: githubReviewCommentConsumer,
    kind: 'github:review_comment',
    summary: (row) => ({ path: row.path, reviewID: row.review_id, createdAt: row.created_at }),
    fields: {
      body: {
        description: 'The text of the comment on a line of the pull request at GitHub.',
        read: (row) => payload.safeParse(row.payload).data?.body ?? null,
      },
    },
  }),
  definePresentation({
    consumer: githubReviewThreadConsumer,
    kind: 'github:review_thread',
    summary: (row) => ({
      path: row.path,
      resolved: row.is_resolved,
      resolvedStateAt: row.resolution_at,
    }),
    fields: {},
  }),
  definePresentation({
    consumer: githubIssueCommentConsumer,
    kind: 'github:issue_comment',
    summary: (row) => ({ onPullRequest: row.is_on_pull_request, createdAt: row.created_at }),
    fields: {
      body: {
        description: 'The text of the comment at GitHub.',
        read: (row) => payload.safeParse(row.payload).data?.body ?? null,
      },
    },
  }),
];
