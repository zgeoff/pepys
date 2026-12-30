import {
  initGithubIssueModel,
  linkInRepository,
  readGithubIssueAliasRow,
  readGithubIssueRow,
  toGithubIssueID,
  toGithubRepoID,
  updateGithubIssueModel,
} from '../generated/github-issue-boundary.ts';
import type {
  EntityID,
  GithubIssueAliasRow,
  GithubIssueMessage,
  GithubIssueModel,
  GithubIssueOperation,
  GithubIssueRow,
} from '../generated/github-issue-boundary.ts';
import { findField } from '../utils/find-field.ts';
import { findNumberedAlias } from '../utils/find-numbered-alias.ts';
import { isSameJSON } from '../utils/is-same-json.ts';
import { shouldTakeAlias } from '../utils/should-take-alias.ts';
import { toAlias } from '../utils/to-alias.ts';

export type { GithubIssueMessage, GithubIssueModel } from '../generated/github-issue-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubIssueModel {
  return initGithubIssueModel();
}

export function update(model: GithubIssueModel, message: GithubIssueMessage): GithubIssueModel {
  return updateGithubIssueModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// The later update wins, and on a tie the later fact in the stream. GitHub never uses an issue ID
// again, so a tombstone is never cleared.
function mapFact(factJSON: string): GithubIssueOperation[] {
  const fact: unknown = JSON.parse(factJSON);
  const type = findField(fact, 'type');
  const at = findField(fact, 'at');
  const factID = findField(fact, 'id');
  const issueID = findField(fact, 'payload', 'issue', 'id');

  if (typeof at !== 'string' || typeof factID !== 'string' || typeof issueID !== 'number') {
    return [];
  }

  const id = toGithubIssueID(`${issueID}`);
  const stored = readGithubIssueRow(id);
  const given = buildRow(id, findField(fact, 'payload'), at);
  const wins = given !== undefined && (stored === undefined || at >= stored.updated_at);
  const row = wins ? given : stored;

  if (row === undefined) {
    return [];
  }

  const deletedAt = type === 'github.issue.deleted' ? at : (stored?.deleted_at ?? null);
  const next: GithubIssueRow = { ...row, deleted_at: deletedAt };

  if (stored !== undefined && isSameJSON(stored, next)) {
    return [];
  }

  const upsert: GithubIssueOperation = { upsert: { github_issue: next } };

  if (!wins) {
    return [upsert];
  }

  const aliases: GithubIssueOperation[] = collectAliases(next)
    .filter((alias) => shouldTakeAlias(alias, readGithubIssueAliasRow(alias.alias)))
    .map((alias) => ({ upsert: { github_issue_alias: alias } }));

  const repositoryLink = linkInRepository({
    from: id,
    to: toGithubRepoID(next.repository_id.slice('github:repo:'.length)),
    confidence: 1,
    evidence: factID,
  });

  return [upsert, ...aliases, repositoryLink];
}

// The URL, and `<owner>/<repo>#<number>` when the URL has an issue's path.
function collectAliases(row: GithubIssueRow): GithubIssueAliasRow[] {
  const url = toAlias(row.url);
  const numbered = findNumberedAlias(url, 'issues', row.number);
  const aliases = numbered === undefined ? [url] : [url, numbered];

  return aliases.map((alias) => ({ alias, entity_id: row.id, updated_at: row.updated_at }));
}

function buildRow(
  id: GithubIssueRow['id'],
  payload: unknown,
  at: string,
): GithubIssueRow | undefined {
  const issue = findField(payload, 'issue');
  const repositoryID = findField(payload, 'repository', 'id');
  const number = findField(issue, 'number');
  const title = findField(issue, 'title');
  const state = findField(issue, 'state');
  const url = findField(issue, 'html_url');
  const createdAt = findField(issue, 'created_at');

  if (typeof repositoryID !== 'number' || typeof number !== 'number') {
    return undefined;
  }

  if (typeof title !== 'string' || typeof state !== 'string' || typeof url !== 'string') {
    return undefined;
  }

  if (typeof createdAt !== 'string') {
    return undefined;
  }

  return {
    id,
    repository_id: toEntityID(`github:repo:${repositoryID}`),
    number,
    title,
    state,
    author_id: findUserID(findField(issue, 'user')),
    url,
    created_at: createdAt,
    updated_at: at,
    closed_at: findString(findField(issue, 'closed_at')),
    deleted_at: null,
    payload: issue,
  };
}

function findUserID(user: unknown): EntityID | null {
  const id = findField(user, 'id');

  return typeof id === 'number' ? toEntityID(`github:user:${id}`) : null;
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
