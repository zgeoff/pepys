import { defineConsumer, defineLinkType, defineTable } from '@pepys/kit';
import { pullRequestReviewFamily } from '../families/pull-request-review-family.ts';
import { aliasTable } from '../utils/alias-table.ts';

const reviews = defineLinkType({
  name: 'reviews',
  from: ['github:pull_request_review'],
  to: ['github:pull_request'],
  hub: false,
  forward: 'reviews',
  reverse: 'reviewed by',
});

export const githubPullRequestReviewConsumer = defineConsumer({
  name: 'github_pull_request_review',
  entry: new URL('../consumers/github-pull-request-review.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [pullRequestReviewFamily.stream] },
  tables: {
    github_pull_request_review: defineTable({
      columns: {
        id: { kind: 'entityID' },
        pull_request_id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        state: { kind: 'text' },
        author_id: { kind: 'entityID', nullable: true },
        url: { kind: 'text' },
        commit_sha: { kind: 'text', nullable: true },
        submitted_at: { kind: 'timestamp', nullable: true },
        updated_at: { kind: 'timestamp' },
        payload: { kind: 'json' },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['pull_request_id'] }],
    }),
    github_pull_request_review_alias: aliasTable,
  },
  entityViews: [
    {
      table: 'github_pull_request_review',
      kind: pullRequestReviewFamily.entityKind,
      id: 'id',
      title: 'state',
      url: 'url',
      actor: 'author_id',
      updatedAt: 'updated_at',
    },
  ],
  reads: ['github_pull_request_review', 'github_pull_request_review_alias'],
  links: [reviews],
});
