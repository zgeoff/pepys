import { definePresentation } from '@pepys/kit';
import { z } from 'zod';
import { githubDeployConsumer } from '../github-deploy-consumer.ts';
import { githubPullRequestConsumer } from '../github-pull-request-consumer.ts';
import { githubReleaseConsumer } from '../github-release-consumer.ts';

const payload = z.object({ body: z.string().nullable().optional() });

export const githubPresentations = [
  definePresentation({
    consumer: githubPullRequestConsumer,
    kind: 'github:pull_request',
    search: ['number'],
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
];
