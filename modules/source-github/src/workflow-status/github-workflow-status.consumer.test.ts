import { expect, test } from 'bun:test';
import { createStubHostRead } from '@pepys/kit/test-utils/create-stub-host-read';
import { applyFact } from './github-workflow-status.consumer.ts';

interface RunOptions {
  runNumber?: number;
  runAttempt?: number;
  conclusion?: string | null;
  event?: string;
  branch?: string;
  path?: string;
  headSHA?: string;
  updatedAt?: string;
}

function setupTest() {
  const rowID = 'github:workflow_status:771:push:.github/workflows/main.yml';
  const repository = { id: 771, full_name: 'wren/kite', default_branch: 'main' };

  const buildRunFact = (options: RunOptions = {}) => {
    const runNumber = options.runNumber ?? 1;
    const updatedAt = options.updatedAt ?? '2026-12-01T10:05:00Z';

    return {
      type: 'github.workflow_run.completed',
      at: updatedAt,
      payload: {
        action: 'completed',
        workflow_run: {
          id: 9000 + runNumber,
          run_number: runNumber,
          run_attempt: options.runAttempt ?? 1,
          event: options.event ?? 'push',
          head_branch: options.branch ?? 'main',
          head_sha: options.headSHA ?? `sha-${runNumber}`,
          conclusion: options.conclusion === undefined ? 'success' : options.conclusion,
          path: options.path ?? '.github/workflows/main.yml',
          html_url: `https://github.example/wren/kite/actions/runs/${9000 + runNumber}`,
          run_started_at: '2026-12-01T10:00:00Z',
          updated_at: updatedAt,
        },
        repository: { ...repository },
      },
    };
  };

  const rows = new Map<string, string>();

  createStubHostRead('GithubWorkflowStatus', rows);

  // Keeps each upserted row, as the host does, so the next fact reads it.
  const apply = (fact: unknown): unknown => {
    const operations = JSON.parse(applyFact(JSON.stringify(fact)));

    for (const operation of operations) {
      const row = operation.upsert.github_workflow_status;

      rows.set(row.id, JSON.stringify(row));
    }

    return operations;
  };

  const readRow = (id = rowID): unknown => {
    const stored = rows.get(id);

    return stored === undefined ? undefined : JSON.parse(stored);
  };

  return { rows, rowID, buildRunFact, apply, readRow };
}

test('it upserts the row of a passing push run on the default branch', () => {
  const ctx = setupTest();
  const operations = ctx.apply(ctx.buildRunFact({ runNumber: 7, headSHA: 'a4c8d84' }));

  expect(operations).toStrictEqual([
    {
      upsert: {
        github_workflow_status: {
          id: ctx.rowID,
          repository_id: 'github:repo:771',
          repository: 'wren/kite',
          workflow_path: '.github/workflows/main.yml',
          event: 'push',
          state: 'passing',
          run_id: 9007,
          run_number: 7,
          run_attempt: 1,
          run_url: 'https://github.example/wren/kite/actions/runs/9007',
          head_sha: 'a4c8d84',
          run_started_at: '2026-12-01T10:00:00Z',
          completed_at: '2026-12-01T10:05:00Z',
          last_passing_sha: 'a4c8d84',
          failing_since: null,
        },
      },
    },
  ]);
});

test.each([
  { conclusion: 'success', state: 'passing' },
  { conclusion: 'failure', state: 'failing' },
  { conclusion: 'timed_out', state: 'failing' },
  { conclusion: 'startup_failure', state: 'failing' },
])('it sets $state for a $conclusion run', (row) => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ conclusion: row.conclusion }));

  expect(ctx.readRow()).toMatchObject({ state: row.state });
});

test.each(['cancelled', 'skipped', 'neutral', 'action_required', 'stale', null])(
  'it changes nothing for a run that concluded %s',
  (conclusion) => {
    const ctx = setupTest();

    expect(ctx.apply(ctx.buildRunFact({ conclusion }))).toStrictEqual([]);
  },
);

test('it keeps the state of a run after one that concluded cancelled', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 1, conclusion: 'failure' }));
  ctx.apply(ctx.buildRunFact({ runNumber: 2, conclusion: 'cancelled' }));

  expect(ctx.readRow()).toMatchObject({ state: 'failing', run_number: 1 });
});

test('it ignores a run on a branch other than the default branch', () => {
  const ctx = setupTest();

  expect(ctx.apply(ctx.buildRunFact({ branch: 'fix-retries' }))).toStrictEqual([]);
});

test.each(['workflow_dispatch', 'pull_request', 'release'])(
  'it ignores a run that the %s event started',
  (event) => {
    const ctx = setupTest();

    expect(ctx.apply(ctx.buildRunFact({ event }))).toStrictEqual([]);
  },
);

test('it keeps a row each for the push runs and the scheduled runs of a workflow', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 4, event: 'push', conclusion: 'success' }));
  ctx.apply(ctx.buildRunFact({ runNumber: 2, event: 'schedule', conclusion: 'failure' }));

  expect({
    push: ctx.readRow('github:workflow_status:771:push:.github/workflows/main.yml'),
    schedule: ctx.readRow('github:workflow_status:771:schedule:.github/workflows/main.yml'),
  }).toMatchObject({
    push: { event: 'push', state: 'passing', run_number: 4 },
    schedule: { event: 'schedule', state: 'failing', run_number: 2 },
  });
});

test('it keeps a row each for two workflows of one repo', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ path: '.github/workflows/main.yml' }));
  ctx.apply(ctx.buildRunFact({ path: '.github/workflows/audit.yml' }));

  expect(ctx.rows.size).toBe(2);
});

test('it strips the ref from the path of a workflow', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ path: '.github/workflows/main.yml@refs/heads/main' }));

  expect(ctx.readRow()).toMatchObject({ workflow_path: '.github/workflows/main.yml' });
});

test('it takes the default branch from the repository of the same payload', () => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact({ branch: 'trunk' });

  fact.payload.repository.default_branch = 'trunk';

  ctx.apply(fact);

  expect(ctx.readRow()).toMatchObject({ run_number: 1 });
});

test('it takes a run with a higher run number', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 3, conclusion: 'success' }));
  ctx.apply(ctx.buildRunFact({ runNumber: 4, conclusion: 'failure' }));

  expect(ctx.readRow()).toMatchObject({ run_number: 4, state: 'failing' });
});

test('it takes a rerun with a higher attempt of the same run', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 3, runAttempt: 1, conclusion: 'failure' }));
  ctx.apply(ctx.buildRunFact({ runNumber: 3, runAttempt: 2, conclusion: 'success' }));

  expect(ctx.readRow()).toMatchObject({ run_number: 3, run_attempt: 2, state: 'passing' });
});

test('it ignores an older run that arrives after a newer one', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 5, conclusion: 'success' }));

  const operations = ctx.apply(ctx.buildRunFact({ runNumber: 4, conclusion: 'failure' }));

  expect({ operations, row: ctx.readRow() }).toMatchObject({
    operations: [],
    row: { run_number: 5, state: 'passing', failing_since: null },
  });
});

test('it ignores an older attempt of the same run', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 2, conclusion: 'success' }));

  expect(
    ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 1, conclusion: 'failure' })),
  ).toStrictEqual([]);
});

test('it ignores a higher attempt of an older run', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ runNumber: 6, runAttempt: 1, conclusion: 'success' }));

  expect(
    ctx.apply(ctx.buildRunFact({ runNumber: 5, runAttempt: 3, conclusion: 'failure' })),
  ).toStrictEqual([]);
});

test('it changes nothing for a second fact of the same run and attempt', () => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact({ runNumber: 5, conclusion: 'failure' });

  ctx.apply(fact);

  const before = ctx.readRow();

  expect({ operations: ctx.apply(fact), row: ctx.readRow() }).toStrictEqual({
    operations: [],
    row: before,
  });
});

test('it follows last_passing_sha and failing_since through pass, fail, fail, pass', () => {
  const ctx = setupTest();

  const steps = [
    { runNumber: 1, conclusion: 'success', updatedAt: '2026-12-01T10:00:00Z' },
    { runNumber: 2, conclusion: 'failure', updatedAt: '2026-12-01T11:00:00Z' },
    { runNumber: 3, conclusion: 'failure', updatedAt: '2026-12-01T12:00:00Z' },
    { runNumber: 4, conclusion: 'success', updatedAt: '2026-12-01T13:00:00Z' },
  ];

  const seen = steps.map((step) => {
    ctx.apply(ctx.buildRunFact(step));

    return structuredClone(ctx.readRow());
  });

  expect(seen).toMatchObject([
    { state: 'passing', last_passing_sha: 'sha-1', failing_since: null },
    { state: 'failing', last_passing_sha: 'sha-1', failing_since: '2026-12-01T11:00:00Z' },
    { state: 'failing', last_passing_sha: 'sha-1', failing_since: '2026-12-01T11:00:00Z' },
    { state: 'passing', last_passing_sha: 'sha-4', failing_since: null },
  ]);
});

test('it starts a failing row with no passing commit', () => {
  const ctx = setupTest();

  ctx.apply(ctx.buildRunFact({ conclusion: 'failure', updatedAt: '2026-12-01T09:30:00Z' }));

  expect(ctx.readRow()).toMatchObject({
    state: 'failing',
    last_passing_sha: null,
    failing_since: '2026-12-01T09:30:00Z',
  });
});

test('it starts a new streak when a failing run follows a passing one', () => {
  const ctx = setupTest();

  ctx.apply(
    ctx.buildRunFact({ runNumber: 1, conclusion: 'failure', updatedAt: '2026-12-01T09:00:00Z' }),
  );

  ctx.apply(
    ctx.buildRunFact({ runNumber: 2, conclusion: 'success', updatedAt: '2026-12-01T10:00:00Z' }),
  );

  ctx.apply(
    ctx.buildRunFact({ runNumber: 3, conclusion: 'failure', updatedAt: '2026-12-01T11:00:00Z' }),
  );

  expect(ctx.readRow()).toMatchObject({
    last_passing_sha: 'sha-2',
    failing_since: '2026-12-01T11:00:00Z',
  });
});

test.each([
  'run_number',
  'run_attempt',
  'head_sha',
  'html_url',
  'run_started_at',
  'updated_at',
  'path',
  'id',
])('it changes nothing for a run that lacks %s', (field) => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact();

  Reflect.deleteProperty(fact.payload.workflow_run, field);

  expect(ctx.apply(fact)).toStrictEqual([]);
});

test.each(['id', 'full_name', 'default_branch'])(
  'it changes nothing for a run whose repository lacks %s',
  (field) => {
    const ctx = setupTest();
    const fact = ctx.buildRunFact();

    Reflect.deleteProperty(fact.payload.repository, field);

    expect(ctx.apply(fact)).toStrictEqual([]);
  },
);

test('it keeps the stored row when a later fact lacks a field', () => {
  const ctx = setupTest();
  const fact = ctx.buildRunFact({ runNumber: 2 });

  ctx.apply(ctx.buildRunFact({ runNumber: 1 }));
  Reflect.deleteProperty(fact.payload.workflow_run, 'head_sha');
  ctx.apply(fact);

  expect(ctx.readRow()).toMatchObject({ run_number: 1 });
});
