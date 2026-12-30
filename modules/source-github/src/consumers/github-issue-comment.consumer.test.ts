import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-issue-comment.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();
  const aliasRows = new Map<string, string>();
  const parentRows = new Map<string, string>();

  createStubHostRead('GithubIssueComment', rows);
  createStubHostRead('GithubIssueCommentAlias', aliasRows);
  createStubHostRead('GithubIssueCommentParent', parentRows);

  return {
    rows,
    aliasRows,
    parentRows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test('it links a comment on an issue to the issue', () => {
  const ctx = setupTest();

  const comment = {
    id: 4001,
    body: 'Sounded it twice.',
    html_url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.issue_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: {
      comment,
      issue: { id: 2107, number: 7 },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue_comment: {
          id: 'github:issue_comment:4001',
          repository_id: 'github:repo:902',
          parent_number: 7,
          is_on_pull_request: false,
          issue_id: 'github:issue:2107',
          author_id: 'github:user:55',
          title: 'Sounded it twice.',
          url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          payload: comment,
        },
      },
    },
    {
      upsert: {
        github_issue_comment_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
          entity_id: 'github:issue_comment:4001',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'comment_on',
        from: 'github:issue_comment:4001',
        to: 'github:issue:2107',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it links a comment on a pull request to the ID in the parent row', () => {
  const ctx = setupTest();

  const comment = {
    id: 4001,
    body: 'Sounded it twice.',
    html_url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  ctx.parentRows.set(
    '["github:repo:902",7]',
    JSON.stringify({
      repository_id: 'github:repo:902',
      number: 7,
      pull_request_id: 'github:pull_request:77',
      waiting: [],
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.issue_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: {
      comment,
      issue: { id: 2107, number: 7, pull_request: {} },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue_comment: {
          id: 'github:issue_comment:4001',
          repository_id: 'github:repo:902',
          parent_number: 7,
          is_on_pull_request: true,
          issue_id: 'github:issue:2107',
          author_id: 'github:user:55',
          title: 'Sounded it twice.',
          url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          payload: comment,
        },
      },
    },
    {
      upsert: {
        github_issue_comment_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
          entity_id: 'github:issue_comment:4001',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'comment_on',
        from: 'github:issue_comment:4001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it holds a comment on an unknown pull request in the parent row, in comment order', () => {
  const ctx = setupTest();

  const comment = {
    id: 4001,
    body: 'Sounded it twice.',
    html_url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  ctx.parentRows.set(
    '["github:repo:902",7]',
    JSON.stringify({
      repository_id: 'github:repo:902',
      number: 7,
      pull_request_id: null,
      waiting: [{ comment: 'github:issue_comment:4002', evidence: 'webhook:github:delivery-0' }],
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.issue_comment.created',
    at: '2026-10-02T08:00:00Z',
    payload: {
      comment,
      issue: { id: 2107, number: 7, pull_request: {} },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue_comment: {
          id: 'github:issue_comment:4001',
          repository_id: 'github:repo:902',
          parent_number: 7,
          is_on_pull_request: true,
          issue_id: 'github:issue:2107',
          author_id: 'github:user:55',
          title: 'Sounded it twice.',
          url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          payload: comment,
        },
      },
    },
    {
      upsert: {
        github_issue_comment_alias: {
          alias: 'https://github.example/acme/harbour/pull/7#issuecomment-4001',
          entity_id: 'github:issue_comment:4001',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      upsert: {
        github_issue_comment_parent: {
          repository_id: 'github:repo:902',
          number: 7,
          pull_request_id: null,
          waiting: [
            { comment: 'github:issue_comment:4001', evidence: 'webhook:github:delivery-1' },
            { comment: 'github:issue_comment:4002', evidence: 'webhook:github:delivery-0' },
          ],
        },
      },
    },
  ]);
});

test('it gives the parent row the pull request and links each waiting comment', () => {
  const ctx = setupTest();

  ctx.parentRows.set(
    '["github:repo:902",7]',
    JSON.stringify({
      repository_id: 'github:repo:902',
      number: 7,
      pull_request_id: null,
      waiting: [{ comment: 'github:issue_comment:4001', evidence: 'webhook:github:delivery-1' }],
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-2',
    type: 'github.pull_request.opened',
    at: '2026-10-02T09:00:00Z',
    payload: { pull_request: { id: 77, number: 7, base: { repo: { id: 902 } } } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue_comment_parent: {
          repository_id: 'github:repo:902',
          number: 7,
          pull_request_id: 'github:pull_request:77',
          waiting: [],
        },
      },
    },
    {
      link: {
        type: 'comment_on',
        from: 'github:issue_comment:4001',
        to: 'github:pull_request:77',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it returns no operations for a pull request the parent row already names', () => {
  const ctx = setupTest();

  ctx.parentRows.set(
    '["github:repo:902",7]',
    JSON.stringify({
      repository_id: 'github:repo:902',
      number: 7,
      pull_request_id: 'github:pull_request:77',
      waiting: [],
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-3',
    type: 'github.pull_request.edited',
    at: '2026-10-03T09:00:00Z',
    payload: { pull_request: { id: 77, number: 7, base: { repo: { id: 902 } } } },
  });

  expect(operations).toStrictEqual([]);
});

test.each([
  { fact: 'an edit', type: 'github.issue_comment.edited', expected: [] },
  {
    fact: 'a deletion',
    type: 'github.issue_comment.deleted',
    expected: ['2026-10-01T08:00:00Z'],
  },
])('it writes only the deletion time for $fact older than the stored row', (row) => {
  const ctx = setupTest();

  const comment = {
    id: 4001,
    body: 'Sounded it twice.',
    html_url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
    user: { id: 55 },
    created_at: '2026-10-02T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:issue_comment:4001',
    JSON.stringify({
      id: 'github:issue_comment:4001',
      repository_id: 'github:repo:902',
      parent_number: 7,
      is_on_pull_request: true,
      issue_id: 'github:issue:2107',
      author_id: 'github:user:55',
      title: 'Sounded it twice.',
      url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
      created_at: '2026-10-02T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      deleted_at: null,
      payload: comment,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    payload: {
      comment,
      issue: { id: 2107, number: 7, pull_request: {} },
      repository: { id: 902 },
    },
    type: row.type,
    at: '2026-10-01T08:00:00Z',
  });

  expect(operations).toStrictEqual(
    row.expected.map((deletedAt) => ({
      upsert: {
        github_issue_comment: {
          id: 'github:issue_comment:4001',
          repository_id: 'github:repo:902',
          parent_number: 7,
          is_on_pull_request: true,
          issue_id: 'github:issue:2107',
          author_id: 'github:user:55',
          title: 'Sounded it twice.',
          url: 'https://github.example/Acme/Harbour/pull/7#issuecomment-4001',
          created_at: '2026-10-02T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          payload: comment,
          deleted_at: deletedAt,
        },
      },
    })),
  );
});
