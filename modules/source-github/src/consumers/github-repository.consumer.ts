import {
  initGithubRepositoryModel,
  readGithubRepositoryAliasRow,
  readGithubRepositoryRow,
  toGithubRepoID,
  updateGithubRepositoryModel,
} from '../generated/github-repository-boundary.ts';
import type {
  EntityID,
  GithubRepositoryAliasRow,
  GithubRepositoryMessage,
  GithubRepositoryModel,
  GithubRepositoryOperation,
  GithubRepositoryRow,
} from '../generated/github-repository-boundary.ts';
import { findField } from '../utils/find-field.ts';
import { isSameJSON } from '../utils/is-same-json.ts';
import { shouldTakeAlias } from '../utils/should-take-alias.ts';
import { toAlias } from '../utils/to-alias.ts';

export type {
  GithubRepositoryMessage,
  GithubRepositoryModel,
} from '../generated/github-repository-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubRepositoryModel {
  return initGithubRepositoryModel();
}

export function update(
  model: GithubRepositoryModel,
  message: GithubRepositoryMessage,
): GithubRepositoryModel {
  return updateGithubRepositoryModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// A `repository` fact wins a tie, and the copy in a pull request fact loses one: GitHub changes
// counters without changing `updated_at`, so most copies tie with the stored row and differ from it
// in no column. A copy never clears `deleted_at`.
function mapFact(factJSON: string): GithubRepositoryOperation[] {
  const fact: unknown = JSON.parse(factJSON);
  const type = findField(fact, 'type');
  const at = findField(fact, 'at');

  if (typeof type !== 'string' || typeof at !== 'string') {
    return [];
  }

  const isCopy = type.startsWith('github.pull_request.');

  const repository = isCopy
    ? findField(fact, 'payload', 'pull_request', 'base', 'repo')
    : findField(fact, 'payload', 'repository');

  const repositoryID = findField(repository, 'id');

  if (typeof repositoryID !== 'number') {
    return [];
  }

  const id = toGithubRepoID(`${repositoryID}`);
  const stored = readGithubRepositoryRow(id);

  // a `repository` fact with no update time takes the time ingest gave it, from the creation time
  const updatedAt =
    findString(findField(repository, 'updated_at')) ?? (isCopy ? null : toGithubTime(at));

  const given = updatedAt === null ? undefined : buildRow(id, repository, updatedAt);

  const wins =
    given !== undefined &&
    (stored === undefined ||
      given.updated_at > stored.updated_at ||
      (!isCopy && given.updated_at === stored.updated_at));

  const row = wins ? given : stored;

  if (row === undefined) {
    return [];
  }

  const deletedAt = type === 'github.repository.deleted' ? at : (stored?.deleted_at ?? null);
  const next: GithubRepositoryRow = { ...row, deleted_at: deletedAt };

  // A fact that loses still names what the repository was once called, and a rebuild can read it
  // after the rename, so its aliases are taken too.
  const aliasOperations: GithubRepositoryOperation[] =
    given === undefined
      ? []
      : collectAliases(given)
          .filter((alias) => shouldTakeAlias(alias, readGithubRepositoryAliasRow(alias.alias)))
          .map((alias) => ({ upsert: { github_repository_alias: alias } }));

  if (stored !== undefined && isSameJSON(stored, next)) {
    return aliasOperations;
  }

  return [{ upsert: { github_repository: next } }, ...aliasOperations];
}

function collectAliases(row: GithubRepositoryRow): GithubRepositoryAliasRow[] {
  return [
    { alias: toAlias(row.url), entity_id: row.id, updated_at: row.updated_at },
    { alias: toAlias(row.full_name), entity_id: row.id, updated_at: row.updated_at },
  ];
}

function buildRow(
  id: GithubRepositoryRow['id'],
  repository: unknown,
  updatedAt: string,
): GithubRepositoryRow | undefined {
  const fullName = findField(repository, 'full_name');
  const url = findField(repository, 'html_url');
  const isPrivate = findField(repository, 'private');
  const isArchived = findField(repository, 'archived');

  if (typeof fullName !== 'string' || typeof url !== 'string') {
    return undefined;
  }

  if (typeof isPrivate !== 'boolean' || typeof isArchived !== 'boolean') {
    return undefined;
  }

  return {
    id,
    full_name: fullName,
    owner_id: findUserID(findField(repository, 'owner')),
    url,
    is_private: isPrivate,
    is_archived: isArchived,
    default_branch: findString(findField(repository, 'default_branch')),
    created_at: findString(findField(repository, 'created_at')),
    updated_at: updatedAt,
    deleted_at: null,
    payload: repository,
  };
}

function findUserID(user: unknown): EntityID | null {
  const id = findField(user, 'id');

  return typeof id === 'number' ? toEntityID(`github:user:${id}`) : null;
}

// GitHub writes its times with no milliseconds, and ingest writes the ones it converts with them.
// Times compare as text, where "07:00:00Z" sorts after "07:00:00.000Z", so both take one form.
function toGithubTime(time: string): string {
  return time.replace('.000Z', 'Z');
}

function findString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function isEntityID(text: string): text is EntityID {
  return text.length > 0;
}

function toEntityID(text: string): EntityID {
  if (!isEntityID(text)) {
    throw new Error('an entity ID is never empty');
  }

  return text;
}
