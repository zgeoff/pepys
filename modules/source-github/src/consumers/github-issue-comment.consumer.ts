import {
  initGithubIssueCommentModel,
  linkCommentOn,
  parseGithubIssueCommentID,
  parseGithubPullRequestID,
  readGithubIssueCommentAliasRow,
  readGithubIssueCommentParentRow,
  readGithubIssueCommentRow,
  toGithubIssueCommentID,
  toGithubIssueID,
  toGithubPullRequestID,
  updateGithubIssueCommentModel,
} from '../generated/github-issue-comment-boundary.ts';
import type {
  EntityID,
  GithubIssueCommentMessage,
  GithubIssueCommentModel,
  GithubIssueCommentOperation,
  GithubIssueCommentParentRow,
  GithubIssueCommentRow,
} from '../generated/github-issue-comment-boundary.ts';
import { findField } from '../utils/find-field.ts';
import { findFirstLine } from '../utils/find-first-line.ts';
import { isSameJSON } from '../utils/is-same-json.ts';
import { shouldTakeAlias } from '../utils/should-take-alias.ts';
import { toAlias } from '../utils/to-alias.ts';

export type {
  GithubIssueCommentMessage,
  GithubIssueCommentModel,
} from '../generated/github-issue-comment-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubIssueCommentModel {
  return initGithubIssueCommentModel();
}

export function update(
  model: GithubIssueCommentModel,
  message: GithubIssueCommentMessage,
): GithubIssueCommentModel {
  return updateGithubIssueCommentModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// a comment on a pull request whose ID the consumer has not read yet
interface WaitingComment {
  comment: string;
  evidence: string;
}

function mapFact(factJSON: string): GithubIssueCommentOperation[] {
  const fact: unknown = JSON.parse(factJSON);
  const type = findField(fact, 'type');

  if (typeof type !== 'string') {
    return [];
  }

  return type.startsWith('github.pull_request.') ? mapPullRequest(fact) : mapComment(fact, type);
}

// The first fact of a pull request gives its ID to the parent row, and links each waiting comment.
function mapPullRequest(fact: unknown): GithubIssueCommentOperation[] {
  const pullRequest = findField(fact, 'payload', 'pull_request');
  const pullRequestID = findField(pullRequest, 'id');
  const number = findField(pullRequest, 'number');
  const repositoryID = findField(pullRequest, 'base', 'repo', 'id');

  if (typeof pullRequestID !== 'number' || typeof number !== 'number') {
    return [];
  }

  if (typeof repositoryID !== 'number') {
    return [];
  }

  const repository = toEntityID(`github:repo:${repositoryID}`);
  const stored = readParentRow(repository, number);

  if (stored !== undefined && stored.pull_request_id !== null) {
    return [];
  }

  const id = toGithubPullRequestID(`${pullRequestID}`);

  const links = collectWaiting(stored?.waiting).flatMap((waiting) => {
    const comment = parseGithubIssueCommentID(waiting.comment);

    return comment === undefined
      ? []
      : [linkCommentOn({ from: comment, to: id, confidence: 1, evidence: waiting.evidence })];
  });

  const parent: GithubIssueCommentParentRow = {
    repository_id: repository,
    number,
    pull_request_id: id,
    waiting: [],
  };

  return [{ upsert: { github_issue_comment_parent: parent } }, ...links];
}

// GitHub never uses a comment ID again, so a tombstone is never cleared.
function mapComment(fact: unknown, type: string): GithubIssueCommentOperation[] {
  const at = findField(fact, 'at');
  const factID = findField(fact, 'id');
  const commentID = findField(fact, 'payload', 'comment', 'id');

  if (typeof at !== 'string' || typeof factID !== 'string' || typeof commentID !== 'number') {
    return [];
  }

  const id = toGithubIssueCommentID(`${commentID}`);
  const stored = readGithubIssueCommentRow(id);
  const given = buildRow(id, findField(fact, 'payload'), at);
  const wins = given !== undefined && (stored === undefined || at >= stored.updated_at);
  const row = wins ? given : stored;

  if (row === undefined) {
    return [];
  }

  const deletedAt = type === 'github.issue_comment.deleted' ? at : (stored?.deleted_at ?? null);
  const next: GithubIssueCommentRow = { ...row, deleted_at: deletedAt };

  if (stored !== undefined && isSameJSON(stored, next)) {
    return [];
  }

  const upsert: GithubIssueCommentOperation = { upsert: { github_issue_comment: next } };

  if (!wins) {
    return [upsert];
  }

  const alias = { alias: toAlias(next.url), entity_id: id, updated_at: next.updated_at };

  const aliases: GithubIssueCommentOperation[] = shouldTakeAlias(
    alias,
    readGithubIssueCommentAliasRow(alias.alias),
  )
    ? [{ upsert: { github_issue_comment_alias: alias } }]
    : [];

  return [upsert, ...aliases, ...resolveParentOperations(next, factID)];
}

// The link to the parent, or, for a pull request the consumer has not read, the parent row that
// holds the comment until it does.
function resolveParentOperations(
  row: GithubIssueCommentRow,
  factID: string,
): GithubIssueCommentOperation[] {
  if (!row.is_on_pull_request) {
    const issue = toGithubIssueID(row.issue_id.slice('github:issue:'.length));

    return [linkCommentOn({ from: row.id, to: issue, confidence: 1, evidence: factID })];
  }

  const stored = readParentRow(row.repository_id, row.parent_number);
  const storedID = stored?.pull_request_id ?? null;
  const pullRequestID = storedID === null ? undefined : parseGithubPullRequestID(storedID);

  if (pullRequestID !== undefined) {
    return [linkCommentOn({ from: row.id, to: pullRequestID, confidence: 1, evidence: factID })];
  }

  const waiting = collectWaiting(stored?.waiting).filter((entry) => entry.comment !== row.id);

  // sorted by comment, so the row is the same in every arrival order
  const later = waiting.findIndex((entry) => entry.comment > row.id);
  const position = later === -1 ? waiting.length : later;

  waiting.splice(position, 0, { comment: row.id, evidence: factID });

  const parent: GithubIssueCommentParentRow = {
    repository_id: row.repository_id,
    number: row.parent_number,
    pull_request_id: null,
    waiting,
  };

  return [{ upsert: { github_issue_comment_parent: parent } }];
}

// The host takes a key of two columns as the JSON list of the values in key order.
function readParentRow(
  repositoryID: EntityID,
  number: number,
): GithubIssueCommentParentRow | undefined {
  return readGithubIssueCommentParentRow(JSON.stringify([repositoryID, number]));
}

function collectWaiting(value: unknown): WaitingComment[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const waiting: WaitingComment[] = [];

  for (const entry of value) {
    const comment = findField(entry, 'comment');
    const evidence = findField(entry, 'evidence');

    if (typeof comment === 'string' && typeof evidence === 'string') {
      waiting.push({ comment, evidence });
    }
  }

  return waiting;
}

function buildRow(
  id: GithubIssueCommentRow['id'],
  payload: unknown,
  at: string,
): GithubIssueCommentRow | undefined {
  const comment = findField(payload, 'comment');
  const issue = findField(payload, 'issue');
  const issueID = findField(issue, 'id');
  const number = findField(issue, 'number');
  const repositoryID = findField(payload, 'repository', 'id');
  const url = findField(comment, 'html_url');
  const createdAt = findField(comment, 'created_at');

  if (typeof issueID !== 'number' || typeof number !== 'number') {
    return undefined;
  }

  if (typeof repositoryID !== 'number') {
    return undefined;
  }

  if (typeof url !== 'string' || typeof createdAt !== 'string') {
    return undefined;
  }

  const onPullRequest = findField(issue, 'pull_request');

  return {
    id,
    repository_id: toEntityID(`github:repo:${repositoryID}`),
    parent_number: number,
    is_on_pull_request: typeof onPullRequest === 'object' && onPullRequest !== null,
    issue_id: toEntityID(`github:issue:${issueID}`),
    author_id: findUserID(findField(comment, 'user')),
    title: findFirstLine(findField(comment, 'body')) ?? '',
    url,
    created_at: createdAt,
    updated_at: at,
    deleted_at: null,
    payload: comment,
  };
}

function findUserID(user: unknown): EntityID | null {
  const id = findField(user, 'id');

  return typeof id === 'number' ? toEntityID(`github:user:${id}`) : null;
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
