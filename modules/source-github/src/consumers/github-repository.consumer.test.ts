import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-repository.consumer.ts';

function setupTest() {
  const rows = new Map<string, string>();
  const aliasRows = new Map<string, string>();

  createStubHostRead('GithubRepository', rows);
  createStubHostRead('GithubRepositoryAlias', aliasRows);

  return {
    rows,
    aliasRows,
    apply: (fact: unknown): unknown => JSON.parse(applyFact(JSON.stringify(fact))),
  };
}

test.each([
  {
    source: 'a repository fact',
    type: 'github.repository.created',
    wrap: (repository: object) => ({ repository }),
  },
  {
    source: 'the copy in a pull request fact',
    type: 'github.pull_request.opened',
    wrap: (repository: object) => ({ pull_request: { base: { repo: repository } } }),
  },
])('it writes the row and aliases of a new repository from $source', (row) => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  };

  const operations = ctx.apply({
    type: row.type,
    at: '2026-10-01T07:00:00Z',
    payload: row.wrap(repository),
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_repository: {
          id: 'github:repo:902',
          full_name: 'Acme/Harbour',
          owner_id: 'github:user:77',
          url: 'https://github.example/Acme/Harbour',
          is_private: false,
          is_archived: false,
          default_branch: 'main',
          created_at: '2026-09-01T08:00:00Z',
          updated_at: '2026-10-01T07:00:00Z',
          deleted_at: null,
          payload: repository,
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'https://github.example/acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: '2026-10-01T07:00:00Z',
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: '2026-10-01T07:00:00Z',
        },
      },
    },
  ]);
});

test.each([
  {
    source: 'a repository fact of an earlier time',
    type: 'github.repository.edited',
    updatedAt: '2026-10-01T06:00:00Z',
    wrap: (repository: object) => ({ repository }),
  },
  {
    source: 'a pull request copy of an earlier time',
    type: 'github.pull_request.opened',
    updatedAt: '2026-10-01T06:00:00Z',
    wrap: (repository: object) => ({ pull_request: { base: { repo: repository } } }),
  },
  {
    source: 'a pull request copy that ties with the stored row and differs from it',
    type: 'github.pull_request.opened',
    updatedAt: '2026-10-01T07:00:00Z',
    wrap: (repository: object) => ({ pull_request: { base: { repo: repository } } }),
  },
])('it returns no operations for $source', (row) => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  };

  ctx.rows.set(
    'github:repo:902',
    JSON.stringify({
      id: 'github:repo:902',
      full_name: 'Acme/Harbour',
      owner_id: 'github:user:77',
      url: 'https://github.example/Acme/Harbour',
      is_private: false,
      is_archived: false,
      default_branch: 'main',
      created_at: '2026-09-01T08:00:00Z',
      updated_at: '2026-10-01T07:00:00Z',
      deleted_at: null,
      payload: repository,
    }),
  );

  ctx.aliasRows.set(
    'https://github.example/acme/harbour',
    JSON.stringify({
      alias: 'https://github.example/acme/harbour',
      entity_id: 'github:repo:902',
      updated_at: '2026-10-01T07:00:00Z',
    }),
  );

  ctx.aliasRows.set(
    'acme/harbour',
    JSON.stringify({
      alias: 'acme/harbour',
      entity_id: 'github:repo:902',
      updated_at: '2026-10-01T07:00:00Z',
    }),
  );

  const operations = ctx.apply({
    type: row.type,
    at: row.updatedAt,
    payload: row.wrap({ ...repository, default_branch: 'trunk', updated_at: row.updatedAt }),
  });

  expect(operations).toStrictEqual([]);
});

test.each([
  {
    source: 'a repository fact that ties and differs',
    type: 'github.repository.edited',
    updatedAt: '2026-10-01T07:00:00Z',
    wrap: (repository: object) => ({ repository }),
  },
  {
    source: 'a pull request copy of a later time',
    type: 'github.pull_request.opened',
    updatedAt: '2026-10-02T07:00:00Z',
    wrap: (repository: object) => ({ pull_request: { base: { repo: repository } } }),
  },
])('it takes the columns of $source', (row) => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  };

  ctx.rows.set(
    'github:repo:902',
    JSON.stringify({
      id: 'github:repo:902',
      full_name: 'Acme/Harbour',
      owner_id: 'github:user:77',
      url: 'https://github.example/Acme/Harbour',
      is_private: false,
      is_archived: false,
      default_branch: 'main',
      created_at: '2026-09-01T08:00:00Z',
      updated_at: '2026-10-01T07:00:00Z',
      deleted_at: null,
      payload: repository,
    }),
  );

  const operations = ctx.apply({
    type: row.type,
    at: row.updatedAt,
    payload: row.wrap({ ...repository, default_branch: 'trunk', updated_at: row.updatedAt }),
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_repository: {
          id: 'github:repo:902',
          full_name: 'Acme/Harbour',
          owner_id: 'github:user:77',
          url: 'https://github.example/Acme/Harbour',
          is_private: false,
          is_archived: false,
          created_at: '2026-09-01T08:00:00Z',
          deleted_at: null,
          default_branch: 'trunk',
          updated_at: row.updatedAt,
          payload: { ...repository, default_branch: 'trunk', updated_at: row.updatedAt },
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'https://github.example/acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: row.updatedAt,
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: row.updatedAt,
        },
      },
    },
  ]);
});

test('it marks a deleted repository, also when the deletion fact is older than the row', () => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  };

  ctx.rows.set(
    'github:repo:902',
    JSON.stringify({
      id: 'github:repo:902',
      full_name: 'Acme/Harbour',
      owner_id: 'github:user:77',
      url: 'https://github.example/Acme/Harbour',
      is_private: false,
      is_archived: false,
      default_branch: 'main',
      created_at: '2026-09-01T08:00:00Z',
      updated_at: '2026-10-01T07:00:00Z',
      deleted_at: null,
      payload: repository,
    }),
  );

  ctx.aliasRows.set(
    'https://github.example/acme/harbour',
    JSON.stringify({
      alias: 'https://github.example/acme/harbour',
      entity_id: 'github:repo:902',
      updated_at: '2026-10-01T07:00:00Z',
    }),
  );

  ctx.aliasRows.set(
    'acme/harbour',
    JSON.stringify({
      alias: 'acme/harbour',
      entity_id: 'github:repo:902',
      updated_at: '2026-10-01T07:00:00Z',
    }),
  );

  const operations = ctx.apply({
    type: 'github.repository.deleted',
    at: '2026-09-30T07:00:00Z',
    payload: { repository: { ...repository, updated_at: '2026-09-30T07:00:00Z' } },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_repository: {
          id: 'github:repo:902',
          full_name: 'Acme/Harbour',
          owner_id: 'github:user:77',
          url: 'https://github.example/Acme/Harbour',
          is_private: false,
          is_archived: false,
          default_branch: 'main',
          created_at: '2026-09-01T08:00:00Z',
          updated_at: '2026-10-01T07:00:00Z',
          payload: repository,
          deleted_at: '2026-09-30T07:00:00Z',
        },
      },
    },
  ]);
});

test('it keeps a deleted repository deleted when a later pull request names it', () => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  };

  ctx.rows.set(
    'github:repo:902',
    JSON.stringify({
      id: 'github:repo:902',
      full_name: 'Acme/Harbour',
      owner_id: 'github:user:77',
      url: 'https://github.example/Acme/Harbour',
      is_private: false,
      is_archived: false,
      default_branch: 'main',
      created_at: '2026-09-01T08:00:00Z',
      updated_at: '2026-10-01T07:00:00Z',
      payload: repository,
      deleted_at: '2026-10-01T08:00:00Z',
    }),
  );

  const operations = ctx.apply({
    type: 'github.pull_request.opened',
    at: '2026-10-02T07:00:00Z',
    payload: {
      pull_request: {
        base: { repo: { ...repository, updated_at: '2026-10-02T07:00:00Z' } },
      },
    },
  });

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_repository: {
          id: 'github:repo:902',
          full_name: 'Acme/Harbour',
          owner_id: 'github:user:77',
          url: 'https://github.example/Acme/Harbour',
          is_private: false,
          is_archived: false,
          default_branch: 'main',
          created_at: '2026-09-01T08:00:00Z',
          updated_at: '2026-10-02T07:00:00Z',
          deleted_at: '2026-10-01T08:00:00Z',
          payload: { ...repository, updated_at: '2026-10-02T07:00:00Z' },
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'https://github.example/acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: '2026-10-02T07:00:00Z',
        },
      },
    },
    {
      upsert: {
        github_repository_alias: {
          alias: 'acme/harbour',
          entity_id: 'github:repo:902',
          updated_at: '2026-10-02T07:00:00Z',
        },
      },
    },
  ]);
});

test('it keeps a repository fact over a pull request copy of the same instant when ingest wrote its time', () => {
  const ctx = setupTest();

  const repository = {
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    private: false,
    archived: false,
    default_branch: 'main',
  };

  const first = ctx.apply({
    type: 'github.repository.created',
    at: '2026-10-01T07:00:00.000Z',
    payload: { repository },
  });

  const row = {
    id: 'github:repo:902',
    full_name: 'Acme/Harbour',
    owner_id: null,
    url: 'https://github.example/Acme/Harbour',
    is_private: false,
    is_archived: false,
    default_branch: 'main',
    created_at: null,
    updated_at: '2026-10-01T07:00:00Z',
    deleted_at: null,
    payload: repository,
  };

  ctx.rows.set('github:repo:902', JSON.stringify(row));

  for (const alias of ['https://github.example/acme/harbour', 'acme/harbour']) {
    ctx.aliasRows.set(
      alias,
      JSON.stringify({ alias, entity_id: 'github:repo:902', updated_at: '2026-10-01T07:00:00Z' }),
    );
  }

  const copy = ctx.apply({
    type: 'github.pull_request.opened',
    at: '2026-10-01T07:00:00Z',
    payload: {
      pull_request: {
        base: {
          repo: { ...repository, default_branch: 'trunk', updated_at: '2026-10-01T07:00:00Z' },
        },
      },
    },
  });

  expect({ first, copy }).toStrictEqual({
    first: [
      { upsert: { github_repository: row } },
      {
        upsert: {
          github_repository_alias: {
            alias: 'https://github.example/acme/harbour',
            entity_id: 'github:repo:902',
            updated_at: '2026-10-01T07:00:00Z',
          },
        },
      },
      {
        upsert: {
          github_repository_alias: {
            alias: 'acme/harbour',
            entity_id: 'github:repo:902',
            updated_at: '2026-10-01T07:00:00Z',
          },
        },
      },
    ],
    copy: [],
  });
});

test.each([['private'], ['archived']])(
  'it returns no operations for a new repository whose fact lacks %s',
  (field) => {
    const ctx = setupTest();

    const repository = {
      id: 902,
      full_name: 'Acme/Harbour',
      html_url: 'https://github.example/Acme/Harbour',
      private: false,
      archived: false,
      updated_at: '2026-10-01T07:00:00Z',
    };

    const operations = ctx.apply({
      type: 'github.repository.created',
      at: '2026-10-01T07:00:00Z',
      payload: {
        repository: Object.fromEntries(Object.entries(repository).filter(([key]) => key !== field)),
      },
    });

    expect(operations).toStrictEqual([]);
  },
);
