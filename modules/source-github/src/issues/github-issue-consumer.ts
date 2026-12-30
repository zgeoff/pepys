import { defineConsumer, defineTable } from '@pepys/kit';
import { issueFamily } from '../families/issue-family.ts';
import { inRepository } from '../repositories/in-repository.ts';
import { aliasTable } from '../utils/alias-table.ts';

export const githubIssueConsumer = defineConsumer({
  name: 'github_issue',
  entry: new URL('../consumers/github-issue.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [issueFamily.stream] },
  tables: {
    github_issue: defineTable({
      columns: {
        id: { kind: 'entityID' },
        repository_id: { kind: 'entityID' },
        number: { kind: 'integer' },
        title: { kind: 'text' },
        state: { kind: 'text' },
        author_id: { kind: 'entityID', nullable: true },
        url: { kind: 'text' },
        created_at: { kind: 'timestamp' },
        updated_at: { kind: 'timestamp' },
        closed_at: { kind: 'timestamp', nullable: true },
        deleted_at: { kind: 'timestamp', nullable: true },
        payload: { kind: 'json' },
      },
      primaryKey: ['id'],
      indexes: [{ columns: ['repository_id'] }],
    }),
    github_issue_alias: aliasTable,
  },
  entityViews: [
    {
      table: 'github_issue',
      kind: issueFamily.entityKind,
      id: 'id',
      title: 'title',
      url: 'url',
      actor: 'author_id',
      updatedAt: 'updated_at',
      deletedAt: 'deleted_at',
    },
  ],
  reads: ['github_issue', 'github_issue_alias'],
  links: [inRepository],
});
