import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-review-comment.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();
  const aliasRows = new Map<string, string>();

  createStubHostRead('GithubReviewComment', rows);
  createStubHostRead('GithubReviewCommentAlias', aliasRows);

  return {
    rows,
    aliasRows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test('it writes the row, alias and thread link of a new first comment', () => {
  const ctx = setupTest();

  const comment = {
    id: 5001,
    body: '\n  This depth looks shallow.\nSound it again.',
    path: 'charts/tides.md',
    html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
    pull_request_review_id: 9001,
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.review_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: { comment, pull_request: { id: 77 }, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_comment: {
          id: 'github:review_comment:5001',
          thread_id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          review_id: 'github:pull_request_review:9001',
          author_id: 'github:user:55',
          title: 'This depth looks shallow.',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          payload: comment,
        },
      },
    },
    {
      upsert: {
        github_review_comment_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
          entity_id: 'github:review_comment:5001',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'comment_in',
        from: 'github:review_comment:5001',
        to: 'github:review_thread:5001',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it puts a reply in the thread of the comment it answers, with its path as the title of an empty body', () => {
  const ctx = setupTest();

  const comment = {
    id: 5001,
    body: '\n  This depth looks shallow.\nSound it again.',
    path: 'charts/tides.md',
    html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
    pull_request_review_id: 9001,
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  const reply = { ...comment, id: 5002, in_reply_to_id: 5001, body: '' };

  const operations = ctx.apply({
    id: 'webhook:github:delivery-2',
    type: 'github.review_comment.created',
    at: '2026-10-02T09:00:00Z',
    payload: { comment: reply, pull_request: { id: 77 }, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_comment: {
          thread_id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          review_id: 'github:pull_request_review:9001',
          author_id: 'github:user:55',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          created_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          id: 'github:review_comment:5002',
          title: 'charts/tides.md',
          updated_at: '2026-10-02T09:00:00Z',
          payload: reply,
        },
      },
    },
    {
      upsert: {
        github_review_comment_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#discussion_r5001',
          entity_id: 'github:review_comment:5002',
          updated_at: '2026-10-02T09:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'comment_in',
        from: 'github:review_comment:5002',
        to: 'github:review_thread:5001',
        confidence: 1,
        evidence: 'webhook:github:delivery-2',
      },
    },
  ]);
});

test('it returns no operations for a fact older than the stored row', () => {
  const ctx = setupTest();

  const comment = {
    id: 5001,
    body: '\n  This depth looks shallow.\nSound it again.',
    path: 'charts/tides.md',
    html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
    pull_request_review_id: 9001,
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:review_comment:5001',
    JSON.stringify({
      id: 'github:review_comment:5001',
      thread_id: 'github:review_thread:5001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      review_id: 'github:pull_request_review:9001',
      author_id: 'github:user:55',
      title: 'This depth looks shallow.',
      path: 'charts/tides.md',
      url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      created_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      deleted_at: null,
      payload: comment,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-3',
    type: 'github.review_comment.edited',
    at: '2026-10-01T08:00:00Z',
    payload: { comment, pull_request: { id: 77 }, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([]);
});

test('it marks a deleted comment with the deletion time', () => {
  const ctx = setupTest();

  const comment = {
    id: 5001,
    body: '\n  This depth looks shallow.\nSound it again.',
    path: 'charts/tides.md',
    html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
    pull_request_review_id: 9001,
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:review_comment:5001',
    JSON.stringify({
      id: 'github:review_comment:5001',
      thread_id: 'github:review_thread:5001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      review_id: 'github:pull_request_review:9001',
      author_id: 'github:user:55',
      title: 'This depth looks shallow.',
      path: 'charts/tides.md',
      url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      created_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      deleted_at: null,
      payload: comment,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-4',
    type: 'github.review_comment.deleted',
    at: '2026-10-01T08:00:00Z',
    payload: { comment, pull_request: { id: 77 }, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_comment: {
          id: 'github:review_comment:5001',
          thread_id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          review_id: 'github:pull_request_review:9001',
          author_id: 'github:user:55',
          title: 'This depth looks shallow.',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          payload: comment,
          deleted_at: '2026-10-01T08:00:00Z',
        },
      },
    },
  ]);
});
