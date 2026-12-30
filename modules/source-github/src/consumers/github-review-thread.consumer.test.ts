import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-review-thread.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();

  createStubHostRead('GithubReviewThread', rows);

  return {
    rows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test('it starts a thread from a reply that arrives first', () => {
  const ctx = setupTest();

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.review_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: {
      comment: {
        id: 5002,
        in_reply_to_id: 5001,
        path: 'charts/tides.md',
        html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      },
      pull_request: { id: 77 },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_thread: {
          id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          started_at: '2026-10-02T08:00:00Z',
          evidence: 'webhook:github:delivery-1',
          is_resolved: false,
          resolution_at: null,
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'thread_on',
        from: 'github:review_thread:5001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it starts a resolved thread from a thread fact, with the URL of its oldest comment', () => {
  const ctx = setupTest();

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.review_thread.resolved',
    entity: 'github:review_thread:5001',
    at: '2026-10-02T08:00:00Z',
    payload: {
      thread: {
        comments: [
          {
            id: 5002,
            path: 'charts/tides.md',
            html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5002',
          },
          {
            id: 5001,
            path: 'charts/tides.md',
            html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          },
        ],
      },
      pull_request: { id: 77 },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_thread: {
          id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          started_at: '2026-10-02T08:00:00Z',
          evidence: 'webhook:github:delivery-1',
          updated_at: '2026-10-02T08:00:00Z',
          is_resolved: true,
          resolution_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'thread_on',
        from: 'github:review_thread:5001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test.each([
  { time: 'a later time', at: '2026-10-02T09:00:00Z' },
  { time: 'the same time, as the later fact in the stream', at: '2026-10-02T08:30:00Z' },
])('it takes an unresolution of $time', (row) => {
  const ctx = setupTest();

  ctx.rows.set(
    'github:review_thread:5001',
    JSON.stringify({
      id: 'github:review_thread:5001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      path: 'charts/tides.md',
      url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      started_at: '2026-10-02T08:00:00Z',
      evidence: 'webhook:github:delivery-1',
      is_resolved: true,
      resolution_at: '2026-10-02T08:30:00Z',
      updated_at: '2026-10-02T08:30:00Z',
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-2',
    type: 'github.review_thread.unresolved',
    entity: 'github:review_thread:5001',
    payload: {
      thread: {
        comments: [
          {
            id: 5002,
            path: 'charts/tides.md',
            html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5002',
          },
          {
            id: 5001,
            path: 'charts/tides.md',
            html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          },
        ],
      },
      pull_request: { id: 77 },
      repository: { id: 902 },
    },
    at: row.at,
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_thread: {
          id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          started_at: '2026-10-02T08:00:00Z',
          evidence: 'webhook:github:delivery-1',
          is_resolved: false,
          resolution_at: row.at,
          updated_at: row.at,
        },
      },
    },
    {
      link: {
        type: 'thread_on',
        from: 'github:review_thread:5001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it keeps the stored earliest fact of a thread when another has the same time', () => {
  const ctx = setupTest();

  ctx.rows.set(
    'github:review_thread:5001',
    JSON.stringify({
      id: 'github:review_thread:5001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      path: 'charts/tides.md',
      url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      started_at: '2026-10-02T08:00:00Z',
      evidence: 'webhook:github:delivery-1',
      is_resolved: false,
      resolution_at: null,
      updated_at: '2026-10-02T08:00:00Z',
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-3',
    type: 'github.review_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: {
      comment: {
        id: 5003,
        in_reply_to_id: 5001,
        path: 'charts/depths.md',
        html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5003',
      },
      pull_request: { id: 77 },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([]);
});

test('it moves only the update time for an unresolved thread on a later comment', () => {
  const ctx = setupTest();

  ctx.rows.set(
    'github:review_thread:5001',
    JSON.stringify({
      id: 'github:review_thread:5001',
      pull_request_id: 'github:pull_request:77',
      repository_id: 'github:repo:902',
      path: 'charts/tides.md',
      url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      started_at: '2026-10-02T08:00:00Z',
      evidence: 'webhook:github:delivery-1',
      is_resolved: false,
      resolution_at: null,
      updated_at: '2026-10-02T08:00:00Z',
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-4',
    type: 'github.review_comment.edited',
    at: '2026-10-03T08:00:00Z',
    payload: {
      comment: {
        id: 5001,
        path: 'charts/tides.md',
        html_url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
      },
      pull_request: { id: 77 },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_review_thread: {
          id: 'github:review_thread:5001',
          pull_request_id: 'github:pull_request:77',
          repository_id: 'github:repo:902',
          path: 'charts/tides.md',
          url: 'https://github.example/Acme/Harbour/pull/7#discussion_r5001',
          started_at: '2026-10-02T08:00:00Z',
          evidence: 'webhook:github:delivery-1',
          is_resolved: false,
          resolution_at: null,
          updated_at: '2026-10-03T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'thread_on',
        from: 'github:review_thread:5001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});
