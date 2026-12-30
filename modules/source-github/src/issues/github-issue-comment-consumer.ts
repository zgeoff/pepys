import { defineConsumer, defineLinkType, defineTable } from '@pepys/kit';
import { issueCommentFamily } from '../families/issue-comment-family.ts';
import { pullRequestFamily } from '../families/pull-request-family.ts';
import { aliasTable } from '../utils/alias-table.ts';

const commentOn = defineLinkType({
  name: 'comment_on',
  from: ['github:issue_comment'],
  to: ['github:issue', 'github:pull_request'],
  hub: false,
  forward: 'comment on',
  reverse: 'has comment',
});

// One row per comment in the conversation of an issue or a pull request. A comment's payload holds
// no ID of its pull request, so the consumer also reads the pull requests and keeps one parent row
// for each number of a repository. A comment that arrives first waits there for its link.
export const githubIssueCommentConsumer = defineConsumer({
  name: 'github_issue_comment',
  entry: new URL('../consumers/github-issue-comment.consumer.ts', import.meta.url),

  // the pull requests come first, so a replay reads each parent before its comments
  input: { mode: 'fact', streams: [pullRequestFamily.stream, issueCommentFamily.stream] },
  tables: {
    github_issue_comment: defineTable({
      columns: {
        id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        parent_number: { kind: 'integer' },
        is_on_pull_request: { kind: 'boolean' },
        issue_id: { kind: 'entityID' },
        author_id: { kind: 'entityID', nullable: true },
        title: { kind: 'text' },
        url: { kind: 'text' },
        created_at: { kind: 'timestamp' },
        updated_at: { kind: 'timestamp' },
        deleted_at: { kind: 'timestamp', nullable: true },
        payload: { kind: 'json' },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['repository_id', 'parent_number'] }],
    }),
    github_issue_comment_alias: aliasTable,
    github_issue_comment_parent: defineTable({
      columns: {
        repository_id: { kind: 'entityID' },
        number: { kind: 'integer' },
        pull_request_id: { kind: 'entityID', nullable: true },
        waiting: { kind: 'json' },
      },
      primaryKey: ['repository_id', 'number'],
      indexes: [],
    }),
  },
  entityViews: [
    {
      table: 'github_issue_comment',
      kind: issueCommentFamily.entityKind,
      id: 'id',
      title: 'title',
      url: 'url',
      actor: 'author_id',
      updatedAt: 'updated_at',
      deletedAt: 'deleted_at',
    },
  ],
  reads: ['github_issue_comment', 'github_issue_comment_alias', 'github_issue_comment_parent'],
  links: [commentOn],
});
