import {
  initGithubPullRequestReviewModel,
  linkReviews,
  readGithubPullRequestReviewAliasRow,
  readGithubPullRequestReviewRow,
  toGithubPullRequestID,
  toGithubPullRequestReviewID,
  updateGithubPullRequestReviewModel,
} from '../generated/github-pull-request-review-boundary.ts';
import type {
  EntityID,
  GithubPullRequestReviewMessage,
  GithubPullRequestReviewModel,
  GithubPullRequestReviewOperation,
  GithubPullRequestReviewRow,
} from '../generated/github-pull-request-review-boundary.ts';
import { findField } from '../utils/find-field.ts';
import { isSameJSON } from '../utils/is-same-json.ts';
import { shouldTakeAlias } from '../utils/should-take-alias.ts';
import { toAlias } from '../utils/to-alias.ts';

export type {
  GithubPullRequestReviewMessage,
  GithubPullRequestReviewModel,
} from '../generated/github-pull-request-review-boundary.ts';

// scriptc takes the model and message types through a re-export, but not the two functions
export function init(): GithubPullRequestReviewModel {
  return initGithubPullRequestReviewModel();
}

export function update(
  model: GithubPullRequestReviewModel,
  message: GithubPullRequestReviewMessage,
): GithubPullRequestReviewModel {
  return updateGithubPullRequestReviewModel(model, message);
}

export function applyFact(factJSON: string): string {
  return JSON.stringify(mapFact(factJSON));
}

// A review's facts are ordered by the update time of its pull request, because a review's
// `submitted_at` can be absent and stays the same across updates. GitHub has no action that takes a
// dismissal back, so a stored `dismissed` state never changes.
function mapFact(factJSON: string): GithubPullRequestReviewOperation[] {
  const fact: unknown = JSON.parse(factJSON);
  const factID = findField(fact, 'id');
  const given = buildRow(findField(fact, 'payload'));

  if (typeof factID !== 'string' || given === undefined) {
    return [];
  }

  const stored = readGithubPullRequestReviewRow(given.id);

  // a dismissal holds whichever fact arrives first, so an older one still marks the stored row
  if (stored !== undefined && given.updated_at < stored.updated_at) {
    return given.state === 'dismissed' && stored.state !== 'dismissed'
      ? [{ upsert: { github_pull_request_review: { ...stored, state: 'dismissed' } } }]
      : [];
  }

  const next: GithubPullRequestReviewRow = {
    ...given,
    state: stored?.state === 'dismissed' ? 'dismissed' : given.state,
  };

  if (stored !== undefined && isSameJSON(stored, next)) {
    return [];
  }

  const alias = { alias: toAlias(next.url), entity_id: next.id, updated_at: next.updated_at };

  const aliases: GithubPullRequestReviewOperation[] = shouldTakeAlias(
    alias,
    readGithubPullRequestReviewAliasRow(alias.alias),
  )
    ? [{ upsert: { github_pull_request_review_alias: alias } }]
    : [];

  const pullRequestLink = linkReviews({
    from: next.id,
    to: toGithubPullRequestID(next.pull_request_id.slice('github:pull_request:'.length)),
    confidence: 1,
    evidence: factID,
  });

  return [{ upsert: { github_pull_request_review: next } }, ...aliases, pullRequestLink];
}

function buildRow(payload: unknown): GithubPullRequestReviewRow | undefined {
  const review = findField(payload, 'review');
  const reviewID = findField(review, 'id');
  const state = findField(review, 'state');
  const url = findField(review, 'html_url');
  const pullRequestID = findField(payload, 'pull_request', 'id');
  const updatedAt = findField(payload, 'pull_request', 'updated_at');
  const repositoryID = findField(payload, 'repository', 'id');

  if (typeof reviewID !== 'number' || typeof state !== 'string' || typeof url !== 'string') {
    return undefined;
  }

  if (typeof pullRequestID !== 'number' || typeof updatedAt !== 'string') {
    return undefined;
  }

  if (typeof repositoryID !== 'number') {
    return undefined;
  }

  return {
    id: toGithubPullRequestReviewID(`${reviewID}`),
    pull_request_id: toEntityID(`github:pull_request:${pullRequestID}`),
    repository_id: toEntityID(`github:repo:${repositoryID}`),
    state,
    author_id: findUserID(findField(review, 'user')),
    url,
    commit_sha: findString(findField(review, 'commit_id')),
    submitted_at: findString(findField(review, 'submitted_at')),
    updated_at: updatedAt,
    payload: review,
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
