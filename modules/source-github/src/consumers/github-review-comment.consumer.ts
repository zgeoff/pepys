import {
  initGithubReviewCommentModel,
  linkCommentIn,
  readGithubReviewCommentAliasRow,
  readGithubReviewCommentRow,
  toGithubReviewCommentID,
  toGithubReviewThreadID,
  updateGithubReviewCommentModel,
} from '../generated/github-review-comment-boundary.ts';
import type {
  EntityID,
  GithubReviewCommentMessage,
  GithubReviewCommentModel,
  GithubReviewCommentOperation,
  GithubReviewCommentRow,
} from '../generated/github-review-comment-boundary.ts';
import { findField } from '../utils/find-field.ts';
import { findFirstLine } from '../utils/find-first-line.ts';
import { isSameJSON } from '../utils/is-same-json.ts';
import { shouldTakeAlias } from '../utils/should-take-alias.ts';
import { toAlias } from '../utils/to-alias.ts';

export type {
  GithubReviewCommentMessage,
  GithubReviewCommentModel,
} from '../generated/github-review-comment-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubReviewCommentModel {
  return initGithubReviewCommentModel();
}

export function update(
  model: GithubReviewCommentModel,
  message: GithubReviewCommentMessage,
): GithubReviewCommentModel {
  return updateGithubReviewCommentModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// The later update wins, and on a tie the later fact in the stream. GitHub never uses a comment ID
// again, so a tombstone is never cleared.
function mapFact(factJSON: string): GithubReviewCommentOperation[] {
  const fact: unknown = JSON.parse(factJSON);
  const type = findField(fact, 'type');
  const at = findField(fact, 'at');
  const factID = findField(fact, 'id');
  const commentID = findField(fact, 'payload', 'comment', 'id');

  if (typeof at !== 'string' || typeof factID !== 'string' || typeof commentID !== 'number') {
    return [];
  }

  const id = toGithubReviewCommentID(`${commentID}`);
  const stored = readGithubReviewCommentRow(id);
  const given = buildRow(id, findField(fact, 'payload'), at);
  const wins = given !== undefined && (stored === undefined || at >= stored.updated_at);
  const row = wins ? given : stored;

  if (row === undefined) {
    return [];
  }

  const deletedAt = type === 'github.review_comment.deleted' ? at : (stored?.deleted_at ?? null);
  const next: GithubReviewCommentRow = { ...row, deleted_at: deletedAt };

  if (stored !== undefined && isSameJSON(stored, next)) {
    return [];
  }

  const upsert: GithubReviewCommentOperation = { upsert: { github_review_comment: next } };

  if (!wins) {
    return [upsert];
  }

  const alias = { alias: toAlias(next.url), entity_id: id, updated_at: next.updated_at };

  const aliases: GithubReviewCommentOperation[] = shouldTakeAlias(
    alias,
    readGithubReviewCommentAliasRow(alias.alias),
  )
    ? [{ upsert: { github_review_comment_alias: alias } }]
    : [];

  const threadLink = linkCommentIn({
    from: id,
    to: toGithubReviewThreadID(next.thread_id.slice('github:review_thread:'.length)),
    confidence: 1,
    evidence: factID,
  });

  return [upsert, ...aliases, threadLink];
}

function buildRow(
  id: GithubReviewCommentRow['id'],
  payload: unknown,
  at: string,
): GithubReviewCommentRow | undefined {
  const comment = findField(payload, 'comment');
  const commentID = findField(comment, 'id');
  const repliedTo = findField(comment, 'in_reply_to_id');
  const path = findField(comment, 'path');
  const url = findField(comment, 'html_url');
  const createdAt = findField(comment, 'created_at');
  const reviewID = findField(comment, 'pull_request_review_id');
  const pullRequestID = findField(payload, 'pull_request', 'id');
  const repositoryID = findField(payload, 'repository', 'id');

  if (typeof commentID !== 'number' || typeof path !== 'string' || typeof url !== 'string') {
    return undefined;
  }

  if (typeof createdAt !== 'string' || typeof pullRequestID !== 'number') {
    return undefined;
  }

  if (typeof repositoryID !== 'number') {
    return undefined;
  }

  const threadID = typeof repliedTo === 'number' ? repliedTo : commentID;

  return {
    id,
    thread_id: toEntityID(`github:review_thread:${threadID}`),
    pull_request_id: toEntityID(`github:pull_request:${pullRequestID}`),
    repository_id: toEntityID(`github:repo:${repositoryID}`),
    review_id:
      typeof reviewID === 'number' ? toEntityID(`github:pull_request_review:${reviewID}`) : null,
    author_id: findUserID(findField(comment, 'user')),
    title: findFirstLine(findField(comment, 'body')) ?? path,
    path,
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
