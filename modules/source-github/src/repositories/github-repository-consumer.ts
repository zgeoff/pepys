import { defineConsumer, defineTable } from '@pepys/kit';
import { pullRequestFamily } from '../families/pull-request-family.ts';
import { repositoryFamily } from '../families/repository-family.ts';
import { aliasTable } from '../utils/alias-table.ts';

// One row per repository, from its `repository` events and from the copy that each pull request
// fact holds, so a repository with no `repository` event has a row too.
export const githubRepositoryConsumer = defineConsumer({
  name: 'github_repository',
  entry: new URL('../consumers/github-repository.consumer.ts', import.meta.url),
  input: { mode: 'fact', streams: [repositoryFamily.stream, pullRequestFamily.stream] },
  tables: {
    github_repository: defineTable({
      columns: {
        id: { kind: 'entityID' },
        full_name: { kind: 'text' },
        owner_id: { kind: 'entityID', nullable: true },
        url: { kind: 'text' },
        is_private: { kind: 'boolean' },
        is_archived: { kind: 'boolean' },
        default_branch: { kind: 'text', nullable: true },
        created_at: { kind: 'timestamp', nullable: true },
        updated_at: { kind: 'timestamp' },
        deleted_at: { kind: 'timestamp', nullable: true },
        payload: { kind: 'json' },
      },
      primaryKey: ['id'],
      indexes: [],
    }),
    github_repository_alias: aliasTable,
  },
  entityViews: [
    {
      table: 'github_repository',
      kind: repositoryFamily.entityKind,
      id: 'id',
      title: 'full_name',
      url: 'url',
      actor: 'owner_id',
      updatedAt: 'updated_at',
      deletedAt: 'deleted_at',
    },
  ],
  reads: ['github_repository', 'github_repository_alias'],
  links: [],
});
