import { defineConsumer, defineLinkType, defineTable } from '@pepys/kit';
import { reviewCommentFamily } from '../families/review-comment-family.ts';
import { aliasTable } from '../utils/alias-table.ts';

const commentIn = defineLinkType({
  name: 'comment_in',
  from: ['github:review_comment'],
  to: ['github:review_thread'],
  hub: false,
  forward: 'comment in',
  reverse: 'has comment',
});

export const githubReviewCommentConsumer = defineConsumer({
  name: 'github_review_comment',
  entry: new URL('../consumers/github-review-comment.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [reviewCommentFamily.stream] },
  tables: {
    github_review_comment: defineTable({
      columns: {
        id: { kind: 'entityID' },
        thread_id: { kind: 'entityID' },
        pull_request_id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        review_id: { kind: 'entityID', nullable: true },
        author_id: { kind: 'entityID', nullable: true },
        title: { kind: 'text' },
        path: { kind: 'text' },
        url: { kind: 'text' },
        created_at: { kind: 'timestamp' },
        updated_at: { kind: 'timestamp' },
        deleted_at: { kind: 'timestamp', nullable: true },
        payload: { kind: 'json' },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['thread_id'] }, { columns: ['pull_request_id'] }],
    }),
    github_review_comment_alias: aliasTable,
  },
  entityViews: [
    {
      table: 'github_review_comment',
      kind: reviewCommentFamily.entityKind,
      id: 'id',
      title: 'title',
      url: 'url',
      actor: 'author_id',
      updatedAt: 'updated_at',
      deletedAt: 'deleted_at',
    },
  ],
  reads: ['github_review_comment', 'github_review_comment_alias'],
  links: [commentIn],
});
