import { defineConsumer, defineLinkType, defineTable } from '@pepys/kit';
import { reviewCommentFamily } from '../families/review-comment-family.ts';
import { reviewThreadFamily } from '../families/review-thread-family.ts';

const threadOn = defineLinkType({
  name: 'thread_on',
  from: ['github:review_thread'],
  to: ['github:pull_request'],
  hub: false,
  forward: 'thread on',
  reverse: 'has thread',
});

// One row per thread, from the comments in it and its own `resolved` and `unresolved` facts. A
// thread that nobody resolved has a fact only on the comment stream. A thread has no alias: its URL
// is the URL of one of its comments.
export const githubReviewThreadConsumer = defineConsumer({
  name: 'github_review_thread',
  entry: new URL('../consumers/github-review-thread.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [reviewCommentFamily.stream, reviewThreadFamily.stream] },
  tables: {
    github_review_thread: defineTable({
      columns: {
        id: { kind: 'entityID' },
        pull_request_id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        path: { kind: 'text' },
        url: { kind: 'text' },
        started_at: { kind: 'timestamp' },
        evidence: { kind: 'text' },
        is_resolved: { kind: 'boolean' },
        resolution_at: { kind: 'timestamp', nullable: true },
        updated_at: { kind: 'timestamp' },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['pull_request_id'] }],
    }),
  },
  entityViews: [
    {
      table: 'github_review_thread',
      kind: reviewThreadFamily.entityKind,
      id: 'id',
      title: 'path',
      url: 'url',
      actor: null,
      updatedAt: 'updated_at',
    },
  ],
  reads: ['github_review_thread'],
  links: [threadOn],
});
