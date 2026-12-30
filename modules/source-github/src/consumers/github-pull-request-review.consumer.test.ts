import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-pull-request-review.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();
  const aliasRows = new Map<string, string>();

  createStubHostRead('GithubPullRequestReview', rows);
  createStubHostRead('GithubPullRequestReviewAlias', aliasRows);

  return {
    rows,
    aliasRows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test('it writes the row, alias and link of a new review, and no pull request row', () => {
  const ctx = setupTest();

  const review = {
    id: 9001,
    state: 'approved',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
    commit_id: 'c0ffee1',
    submitted_at: '2026-10-02T08:00:00Z',
  };

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.pull_request_review.submitted',
    at: '2026-10-02T08:00:00Z',
    payload: {
      review,
      pull_request: { id: 77, updated_at: '2026-10-02T08:00:00Z' },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_pull_request_review: {
          id: 'github:pull_request_review:9001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          state: 'approved',
          author_id: 'github:user:55',
          url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
          commit_sha: 'c0ffee1',
          submitted_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          payload: review,
        },
      },
    },
    {
      upsert: {
        github_pull_request_review_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
          entity_id: 'github:pull_request_review:9001',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'reviews',
        from: 'github:pull_request_review:9001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it returns no operations for a fact whose pull request is older than the stored one', () => {
  const ctx = setupTest();

  const review = {
    id: 9001,
    state: 'approved',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
    commit_id: 'c0ffee1',
    submitted_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:pull_request_review:9001',
    JSON.stringify({
      id: 'github:pull_request_review:9001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      state: 'approved',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
      commit_sha: 'c0ffee1',
      submitted_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      payload: review,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-2',
    type: 'github.pull_request_review.edited',
    at: '2026-10-02T08:00:00Z',
    payload: {
      review: { ...review, state: 'commented' },
      pull_request: { id: 77, updated_at: '2026-10-01T08:00:00Z' },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([]);
});

test('it keeps a dismissed review dismissed when a later fact says otherwise', () => {
  const ctx = setupTest();

  const review = {
    id: 9001,
    state: 'approved',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
    commit_id: 'c0ffee1',
    submitted_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:pull_request_review:9001',
    JSON.stringify({
      id: 'github:pull_request_review:9001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
      commit_sha: 'c0ffee1',
      submitted_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      payload: review,
      state: 'dismissed',
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-3',
    type: 'github.pull_request_review.edited',
    at: '2026-10-02T08:00:00Z',
    payload: {
      review,
      pull_request: { id: 77, updated_at: '2026-10-03T08:00:00Z' },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_pull_request_review: {
          id: 'github:pull_request_review:9001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          author_id: 'github:user:55',
          url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
          commit_sha: 'c0ffee1',
          submitted_at: '2026-10-02T08:00:00Z',
          payload: review,
          state: 'dismissed',
          updated_at: '2026-10-03T08:00:00Z',
        },
      },
    },
    {
      upsert: {
        github_pull_request_review_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#pullrequestreview-9001',
          entity_id: 'github:pull_request_review:9001',
          updated_at: '2026-10-03T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'reviews',
        from: 'github:pull_request_review:9001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-3',
      },
    },
  ]);
});

test('it dismisses a stored review from a dismissal older than the row', () => {
  const ctx = setupTest();

  const review = {
    id: 9001,
    state: 'approved',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
    commit_id: 'c0ffee1',
    submitted_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:pull_request_review:9001',
    JSON.stringify({
      id: 'github:pull_request_review:9001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      state: 'approved',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
      commit_sha: 'c0ffee1',
      submitted_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-03T08:00:00Z',
      payload: review,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-4',
    type: 'github.pull_request_review.dismissed',
    at: '2026-10-02T08:00:00Z',
    payload: {
      review: { ...review, state: 'dismissed' },
      pull_request: { id: 77, updated_at: '2026-10-02T09:00:00Z' },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_pull_request_review: {
          id: 'github:pull_request_review:9001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          author_id: 'github:user:55',
          url: 'https://github.example/Acme/Harbour/pull/7#pullrequestreview-9001',
          commit_sha: 'c0ffee1',
          submitted_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-03T08:00:00Z',
          payload: review,
          state: 'dismissed',
        },
      },
    },
  ]);
});
