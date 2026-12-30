import {
  initGithubReviewThreadModel,
  linkThreadOn,
  readGithubReviewThreadRow,
  toGithubPullRequestID,
  toGithubReviewThreadID,
  updateGithubReviewThreadModel,
} from '../generated/github-review-thread-boundary.ts';
import type {
  EntityID,
  GithubReviewThreadMessage,
  GithubReviewThreadModel,
  GithubReviewThreadOperation,
  GithubReviewThreadRow,
} from '../generated/github-review-thread-boundary.ts';
import { findField } from '../utils/find-field.ts';

export type {
  GithubReviewThreadMessage,
  GithubReviewThreadModel,
} from '../generated/github-review-thread-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubReviewThreadModel {
  return initGithubReviewThreadModel();
}

export function update(
  model: GithubReviewThreadModel,
  message: GithubReviewThreadMessage,
): GithubReviewThreadModel {
  return updateGithubReviewThreadModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// What one fact, of a comment or of the thread, says about its thread.
interface ThreadFact {
  id: GithubReviewThreadRow['id'];
  pullRequestID: number;
  repositoryID: number;
  path: string;
  url: string;
  at: string;
  evidence: string;

  // null for a comment fact, which says nothing about the resolution
  isResolved: boolean | null;
}

// The earliest fact gives the path, URL and evidence, and a tie keeps the stored one. On a tie of
// thread facts the later one wins: a fact with no time of its own takes its pull request's update
// time, so "resolved" and a later "unresolved" can share a time.
function mapFact(factJSON: string): GithubReviewThreadOperation[] {
  const fact = pickThreadFact(JSON.parse(factJSON));

  if (fact === undefined) {
    return [];
  }

  const stored = readGithubReviewThreadRow(fact.id);
  const next = buildRow(fact, stored);

  if (stored !== undefined && JSON.stringify(stored) === JSON.stringify(next)) {
    return [];
  }

  const pullRequestLink = linkThreadOn({
    from: next.id,
    to: toGithubPullRequestID(next.pull_request_id.slice('github:pull_request:'.length)),
    confidence: 1,
    evidence: next.evidence,
  });

  return [{ upsert: { github_review_thread: next } }, pullRequestLink];
}

function buildRow(
  fact: ThreadFact,
  stored: GithubReviewThreadRow | undefined,
): GithubReviewThreadRow {
  const isEarliest = stored === undefined || fact.at < stored.started_at;
  const storedResolvedAt = stored?.resolution_at ?? null;

  const isResolution =
    fact.isResolved !== null && (storedResolvedAt === null || fact.at >= storedResolvedAt);

  return {
    id: fact.id,
    pull_request_id:
      stored?.pull_request_id ?? toEntityID(`github:pull_request:${fact.pullRequestID}`),
    repository_id: stored?.repository_id ?? toEntityID(`github:repo:${fact.repositoryID}`),
    path: isEarliest ? fact.path : stored.path,
    url: isEarliest ? fact.url : stored.url,
    started_at: isEarliest ? fact.at : stored.started_at,
    evidence: isEarliest ? fact.evidence : stored.evidence,
    is_resolved: isResolution ? fact.isResolved === true : (stored?.is_resolved ?? false),
    resolution_at: isResolution ? fact.at : storedResolvedAt,
    updated_at: stored !== undefined && stored.updated_at > fact.at ? stored.updated_at : fact.at,
  };
}

function pickThreadFact(fact: unknown): ThreadFact | undefined {
  const type = findField(fact, 'type');
  const at = findField(fact, 'at');
  const factID = findField(fact, 'id');
  const entity = findField(fact, 'entity');
  const payload = findField(fact, 'payload');
  const pullRequestID = findField(payload, 'pull_request', 'id');
  const repositoryID = findField(payload, 'repository', 'id');

  if (typeof type !== 'string' || typeof at !== 'string' || typeof factID !== 'string') {
    return undefined;
  }

  if (typeof pullRequestID !== 'number' || typeof repositoryID !== 'number') {
    return undefined;
  }

  const isComment = type.startsWith('github.review_comment.');

  const comment = isComment
    ? findField(payload, 'comment')
    : findFirstComment(findField(payload, 'thread', 'comments'));

  const path = findField(comment, 'path');
  const url = findField(comment, 'html_url');

  if (typeof path !== 'string' || typeof url !== 'string') {
    return undefined;
  }

  const threadID = isComment ? findCommentThreadID(comment) : findEntityThreadID(entity);

  if (threadID === undefined) {
    return undefined;
  }

  return {
    id: toGithubReviewThreadID(threadID),
    pullRequestID,
    repositoryID,
    path,
    url,
    at,
    evidence: factID,
    isResolved: isComment ? null : type === 'github.review_thread.resolved',
  };
}

// GitHub points every reply at the first comment of its thread.
function findCommentThreadID(comment: unknown): string | undefined {
  const repliedTo = findField(comment, 'in_reply_to_id');
  const threadID = typeof repliedTo === 'number' ? repliedTo : findField(comment, 'id');

  return typeof threadID === 'number' ? `${threadID}` : undefined;
}

// ingest names a thread fact's thread in its `entity`
function findEntityThreadID(entity: unknown): string | undefined {
  const start = 'github:review_thread:';

  return typeof entity === 'string' && entity.startsWith(start)
    ? entity.slice(start.length)
    : undefined;
}

// the comment with the smallest ID, which is the oldest one the fact lists
function findFirstComment(comments: unknown): unknown {
  if (!Array.isArray(comments)) {
    return undefined;
  }

  let first: unknown;
  let firstID = 0;

  for (const comment of comments) {
    const id = findField(comment, 'id');

    if (typeof id === 'number' && (first === undefined || id < firstID)) {
      first = comment;
      firstID = id;
    }
  }

  return first;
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
