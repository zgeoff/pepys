import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-issue.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();
  const aliasRows = new Map<string, string>();

  createStubHostRead('GithubIssue', rows);
  createStubHostRead('GithubIssueAlias', aliasRows);

  return {
    rows,
    aliasRows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test('it writes the row, both aliases and the repository link of a new issue', () => {
  const ctx = setupTest();

  const issue = {
    id: 2107,
    number: 7,
    title: 'Reset the north buoy',
    state: 'closed',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/issues/7',
    created_at: '2026-10-01T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
    closed_at: '2026-10-02T08:00:00Z',
  };

  const operations = ctx.apply({
    id: 'webhook:github:delivery-1',
    type: 'github.issue.closed',
    at: '2026-10-02T08:00:00Z',
    payload: { issue, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue: {
          id: 'github:issue:2107',
          repository_id: 'github:repo:902',
          number: 7,
          title: 'Reset the north buoy',
          state: 'closed',
          author_id: 'github:user:55',
          url: 'https://github.example/Acme/Harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          closed_at: '2026-10-02T08:00:00Z',
          deleted_at: null,
          payload: issue,
        },
      },
    },
    {
      upsert: {
        github_issue_alias: {
          alias: 'https://github.example/acme/harbour/issues/7',
          entity_id: 'github:issue:2107',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      upsert: {
        github_issue_alias: {
          alias: 'acme/harbour#7',
          entity_id: 'github:issue:2107',
          updated_at: '2026-10-02T08:00:00Z',
        },
      },
    },
    {
      link: {
        type: 'in_repository',
        from: 'github:issue:2107',
        to: 'github:repo:902',
        confidence: 1,
        evidence: 'webhook:github:delivery-1',
      },
    },
  ]);
});

test('it returns no operations for a fact older than the stored row', () => {
  const ctx = setupTest();

  const issue = {
    id: 2107,
    number: 7,
    title: 'Reset the north buoy',
    state: 'closed',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/issues/7',
    created_at: '2026-10-01T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
    closed_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:issue:2107',
    JSON.stringify({
      id: 'github:issue:2107',
      repository_id: 'github:repo:902',
      number: 7,
      title: 'Reset the north buoy',
      state: 'closed',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/issues/7',
      created_at: '2026-10-01T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      closed_at: '2026-10-02T08:00:00Z',
      deleted_at: null,
      payload: issue,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-2',
    type: 'github.issue.edited',
    at: '2026-10-01T09:00:00Z',
    payload: { issue: { ...issue, title: 'An older title' }, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([]);
});

test('it writes only the deletion time of a deletion older than the stored row', () => {
  const ctx = setupTest();

  const issue = {
    id: 2107,
    number: 7,
    title: 'Reset the north buoy',
    state: 'closed',
    user: { id: 55 },
    html_url: 'https://github.example/Acme/Harbour/issues/7',
    created_at: '2026-10-01T08:00:00Z',
    updated_at: '2026-10-02T08:00:00Z',
    closed_at: '2026-10-02T08:00:00Z',
  };

  ctx.rows.set(
    'github:issue:2107',
    JSON.stringify({
      id: 'github:issue:2107',
      repository_id: 'github:repo:902',
      number: 7,
      title: 'Reset the north buoy',
      state: 'closed',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/issues/7',
      created_at: '2026-10-01T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      closed_at: '2026-10-02T08:00:00Z',
      deleted_at: null,
      payload: issue,
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-3',
    type: 'github.issue.deleted',
    at: '2026-10-01T09:00:00Z',
    payload: { issue, repository: { id: 902 } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_issue: {
          id: 'github:issue:2107',
          repository_id: 'github:repo:902',
          number: 7,
          title: 'Reset the north buoy',
          state: 'closed',
          author_id: 'github:user:55',
          url: 'https://github.example/Acme/Harbour/issues/7',
          created_at: '2026-10-01T08:00:00Z',
          updated_at: '2026-10-02T08:00:00Z',
          closed_at: '2026-10-02T08:00:00Z',
          payload: issue,
          deleted_at: '2026-10-01T09:00:00Z',
        },
      },
    },
  ]);
});

test('it returns no operations for an equal fact when the host returns the payload with sorted keys', () => {
  const ctx = setupTest();

  ctx.rows.set(
    'github:issue:2107',
    JSON.stringify({
      id: 'github:issue:2107',
      repository_id: 'github:repo:902',
      number: 7,
      title: 'Reset the north buoy',
      state: 'open',
      author_id: 'github:user:55',
      url: 'https://github.example/Acme/Harbour/issues/7',
      created_at: '2026-10-01T08:00:00Z',
      updated_at: '2026-10-02T08:00:00Z',
      closed_at: null,
      deleted_at: null,
      payload: {
        created_at: '2026-10-01T08:00:00Z',
        html_url: 'https://github.example/Acme/Harbour/issues/7',
        id: 2107,
        labels: [{ id: 1, name: 'buoys' }],
        number: 7,
        state: 'open',
        title: 'Reset the north buoy',
        updated_at: '2026-10-02T08:00:00Z',
        user: { id: 55 },
      },
    }),
  );

  const operations = ctx.apply({
    id: 'webhook:github:delivery-4',
    type: 'github.issue.labeled',
    at: '2026-10-02T08:00:00Z',
    payload: {
      issue: {
        id: 2107,
        number: 7,
        title: 'Reset the north buoy',
        state: 'open',
        user: { id: 55 },
        labels: [{ name: 'buoys', id: 1 }],
        html_url: 'https://github.example/Acme/Harbour/issues/7',
        created_at: '2026-10-01T08:00:00Z',
        updated_at: '2026-10-02T08:00:00Z',
      },
      repository: { id: 902 },
    },
  });

  expect(operations).toStrictEqual([]);
});
