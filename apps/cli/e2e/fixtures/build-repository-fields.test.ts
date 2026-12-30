import { expect, test } from 'bun:test';
import { buildRepositoryFields } from './build-repository-fields.ts';

test('it builds the fields of the repository Acme/Harbour', () => {
  expect(buildRepositoryFields()).toStrictEqual({
    id: 902,
    full_name: 'Acme/Harbour',
    html_url: 'https://github.example/Acme/Harbour',
    owner: { id: 77 },
    private: false,
    archived: false,
    default_branch: 'main',
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-10-01T07:00:00Z',
  });
});
